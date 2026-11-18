import test from "node:test";
import assert from "node:assert/strict";
import { proxyAiRequest } from "../../frontend/src/lib/ai/gateway.ts";
import { createServer } from "../src/server.js";
import { createAssistant } from "../src/assistant.js";
import { createHotelClient } from "../src/hotel-client.js";
import { config, NOW, json, listen, fixtureServer } from "./helpers.js";

const baseOptions = { backendUrl: "http://localhost:8080", serviceUrl: "http://127.0.0.1:8091", accessToken: "real-cookie-token", serviceToken: "service-secret" };
const request = (body = {}, origin = "http://localhost:3000") => new Request("http://localhost:3000/api/ai/staff", {
  method: "POST", headers: { "Content-Type": "application/json", Origin: origin, "x-hotel-access-token": "forged", Authorization: "Bearer attacker" },
  body: JSON.stringify(body),
});
test("Next gateway injects server-held credentials and fixed endpoints only", async () => {
  let captured;
  const response = await proxyAiRequest(request({ task: "summary" }), "staff", {
    ...baseOptions, fetchImpl: async (url, options) => { captured = { url, options }; return json({ kind: "staff", answer: "safe" }); },
  });
  assert.equal(response.status, 200);
  assert.equal(captured.url, "http://127.0.0.1:8091/v1/staff");
  assert.equal(captured.options.headers.get("authorization"), "Bearer service-secret");
  assert.equal(captured.options.headers.get("x-hotel-access-token"), "real-cookie-token");
  assert.equal(captured.options.headers.get("cookie"), null);
  assert.equal(captured.options.redirect, "error");
  assert.ok(!(await response.text()).includes("real-cookie-token"));
});
test("gateway blocks cross-origin, unknown actions, wrong method and oversized input", async () => {
  let called = false;
  const options = { ...baseOptions, fetchImpl: async () => { called = true; return json({}); } };
  assert.equal((await proxyAiRequest(request({}, "https://attacker.test"), "staff", options)).status, 403);
  assert.equal((await proxyAiRequest(request(), "../payments", options)).status, 404);
  assert.equal((await proxyAiRequest(new Request("http://localhost:3000/api/ai/chat"), "chat", options)).status, 405);
  assert.equal((await proxyAiRequest(request({ message: "x".repeat(17000) }), "chat", options)).status, 413);
  assert.equal(called, false);
});
test("gateway only refreshes user auth for backend session errors, not service key errors", async () => {
  for (const [code, expected] of [["UNAUTHORIZED", 502], ["SESSION_EXPIRED", 401], ["AUTH_REQUIRED", 401]]) {
    const response = await proxyAiRequest(request(), "staff", {
      ...baseOptions, fetchImpl: async () => json({ error: { code, message: "error" } }, 401),
    });
    assert.equal(response.status, expected);
  }
});
test("gateway health does not forward user credentials; requests are not cached", async () => {
  let headers;
  const response = await proxyAiRequest(new Request("http://localhost:3000/api/ai/status"), "status", {
    ...baseOptions, fetchImpl: async (_url, options) => { headers = options.headers; return json({ status: "ok", aiConfigured: false }); },
  });
  assert.equal(headers.get("x-hotel-access-token"), null);
  assert.equal(response.headers.get("cache-control"), "no-store");
});
test("gateway -> AI -> protected backend verifies scope before reading data", async t => {
  const calls = [];
  const upstream = await fixtureServer(t, (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const token = req.headers.authorization?.replace("Bearer ", "");
    calls.push({ path: url.pathname, token, hotelId: url.searchParams.get("hotelId") });
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/api/auth/me") {
      if (!["staff-token", "guest-token", "admin-token"].includes(token)) { res.statusCode = 401; return res.end("{}"); }
      return res.end(JSON.stringify({ userId: 1, role: token === "staff-token" ? "ROLE_STAFF" : token === "admin-token" ? "ROLE_ADMIN" : "ROLE_GUEST", assignedHotelId: 1 }));
    }
    if (url.pathname === "/api/admin/bookings") return res.end("[]");
    if (url.pathname === "/api/admin/dashboard/summary") return res.end(JSON.stringify({
      totalBookingsToday: 1, totalBookingsAll: 10, confirmedBookingsToday: 1, pendingBookingsToday: 0,
      revenueToday: 1000000, revenueThisMonth: 5000000, totalHotels: 1, totalRooms: 10, totalUsers: 3,
    }));
    res.statusCode = 404; res.end("{}");
  });
  const cfg = config({ hotelBaseUrl: upstream, token: "s".repeat(32) });
  const assistant = createAssistant({ config: cfg, hotelClient: createHotelClient(cfg),
    extractIntent: async () => { throw new Error("Structured endpoints must not call a model"); }, now: () => NOW });
  const aiUrl = await listen(createServer({ config: cfg, assistant }), t);
  const options = { ...baseOptions, backendUrl: upstream, serviceUrl: aiUrl, serviceToken: cfg.token, accessToken: "staff-token" };
  const result = await proxyAiRequest(request({ task: "summary" }), "staff", options);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).state.staff.hotelId, 1);
  assert.equal(calls.find(row => row.path === "/api/admin/bookings").hotelId, "1");
  const before = calls.filter(row => row.path === "/api/admin/bookings").length;
  assert.equal((await proxyAiRequest(request({ hotelId: 2 }), "staff", options)).status, 403);
  assert.equal((await proxyAiRequest(request(), "staff", { ...options, accessToken: "guest-token" })).status, 403);
  assert.equal((await proxyAiRequest(request({ metric: "overview" }), "reports", options)).status, 403);
  assert.equal(calls.filter(row => row.path === "/api/admin/bookings").length, before);
  assert.equal((await proxyAiRequest(request(), "staff", { ...options, accessToken: "forged-token" })).status, 401);
  assert.equal((await proxyAiRequest(request({ metric: "overview" }), "reports", { ...options, accessToken: "admin-token" })).status, 200);
  assert.equal((await proxyAiRequest(request(), "staff", { ...options, backendUrl: "http://localhost:9999" })).status, 409);
  assert.ok(calls.every(row => row.token !== cfg.token));
});

test("gateway shows a user-facing message when natural-language AI is not configured", async () => {
  const response = await proxyAiRequest(request({message:"test"}), "chat", { ...baseOptions,
    fetchImpl: async () => json({error:{code:"AI_NOT_CONFIGURED",message:"LLM_API_KEY and LLM_MODEL"}},503) });
  const payload = await response.json();
  assert.equal(response.status,503);
  assert.ok(!payload.message.includes("LLM_API_KEY"));
  assert.match(payload.message,/biểu mẫu/);
});
