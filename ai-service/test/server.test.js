import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "../src/server.js";
import { createAssistant } from "../src/assistant.js";
import { createIntentExtractor } from "../src/intent.js";
import { createHotelClient } from "../src/hotel-client.js";
import { loadConfig } from "../src/config.js";
import { requestJson } from "../src/http-client.js";
import { todayIn } from "../src/validation.js";
import { config, NOW, baseFilters, hotels, room, intent, completion, json, listen, fixtureServer } from "./helpers.js";

const post = (base, path, data, headers = {}) => fetch(base + path, {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(data),
});
async function app(t, cfg = config()) {
  const assistant = createAssistant({
    config: cfg, hotelClient: { hotels: async () => hotels, availability: async () => [room] },
    extractIntent: createIntentExtractor(cfg), now: () => NOW,
  });
  return listen(createServer({ config: cfg, assistant }), t);
}
test("health differentiates running service from configured natural-language AI", async t => {
  const base = await app(t);
  const result = await (await fetch(base + "/health")).json();
  assert.equal(result.status, "ok");
  assert.equal(result.aiConfigured, false);
});
test("structured search and sourced FAQ work over HTTP without model; chat returns 503", async t => {
  const base = await app(t);
  const response = await post(base, "/v1/search", { filters: baseFilters });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const result = await response.json();
  assert.equal(result.rooms[0].totalForRequestedRooms, 1600000);
  assert.equal(result.requestId, response.headers.get("x-request-id"));
  const faqResponse = await post(base, "/v1/faq", { topic: "payment" });
  assert.match((await faqResponse.json()).answer, /IPN/);
  const chatResponse = await post(base, "/v1/chat", { message: "Tìm phòng" });
  assert.equal(chatResponse.status, 503);
  assert.equal((await chatResponse.json()).error.code, "AI_NOT_CONFIGURED");
});
test("requires configured service token and blocks direct browser requests", async t => {
  const token = "a".repeat(32);
  const base = await app(t, config({ token }));
  assert.equal((await post(base, "/v1/search", { filters: baseFilters })).status, 401);
  assert.equal((await post(base, "/v1/search", { filters: baseFilters }, { Authorization: "Bearer " + token })).status, 200);
  assert.equal((await post(base, "/v1/search", { filters: baseFilters }, {
    Authorization: "Bearer " + token, Origin: "https://attacker.example",
  })).status, 403);
});
test("rejects invalid JSON, arrays, unknown fields, wrong content type and oversized body", async t => {
  const base = await app(t);
  const badJson = await fetch(base + "/v1/chat", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: "{",
  });
  assert.equal(badJson.status, 400);
  assert.equal((await post(base, "/v1/search", [])).status, 400);
  assert.equal((await post(base, "/v1/search", { filters: baseFilters, endpoint: "http://attacker" })).status, 400);
  assert.equal((await post(base, "/v1/chat", { message: "a".repeat(17000) })).status, 413);
  assert.equal((await fetch(base + "/v1/chat", { method: "POST", body: "{}" })).status, 415);
  assert.equal((await post(base, "/v1/faq", { topic: "secret" })).status, 400);
  assert.equal((await fetch(base + "/missing")).status, 404);
});
test("rate limit bounds calls per peer", async t => {
  const base = await app(t);
  for (let index = 0; index < 30; index++) {
    assert.equal((await post(base, "/v1/faq", { topic: "offline" })).status, 200);
  }
  const limited = await post(base, "/v1/faq", { topic: "offline" });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "60");
});
test("real HTTP pipeline calls only model extraction and public backend GET endpoints", async t => {
  const calls = [];
  let modelRequest;
  const upstream = await fixtureServer(t, (req, res) => {
    calls.push({ method: req.method, url: req.url, auth: req.headers.authorization });
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/v1/chat/completions") {
      let raw = "";
      req.on("data", chunk => { raw += chunk; });
      req.on("end", () => {
        modelRequest = JSON.parse(raw);
        res.end(JSON.stringify(completion(intent({
          filters: { ...intent().filters, maxPricePerNight: 900000 },
        }))));
      });
    } else if (req.url === "/api/hotels") res.end(JSON.stringify(hotels));
    else if (req.url.startsWith("/api/availability/search?")) res.end(JSON.stringify([room]));
    else { res.statusCode = 404; res.end("{}"); }
  });
  const cfg = config({ hotelBaseUrl: upstream, llmBaseUrl: upstream + "/v1", llmApiKey: "private-test-key", llmModel: "test-model" });
  const assistant = createAssistant({
    config: cfg, hotelClient: createHotelClient(cfg), extractIntent: createIntentExtractor(cfg), now: () => NOW,
  });
  const base = await listen(createServer({ config: cfg, assistant }), t);
  const response = await post(base, "/v1/chat", { message: "Tìm phòng Đà Nẵng, 2 khách, từ 1 đến 3/2/2030, dưới 900 nghìn mỗi đêm" });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.rooms[0].pricePerNight, 800000);
  assert.equal(result.state.maxPricePerNight, 900000);
  assert.ok(!JSON.stringify(result).includes("private-test-key"));
  assert.equal(calls.length, 3);
  assert.equal(calls[0].auth, "Bearer private-test-key");
  assert.equal(calls[1].auth, undefined);
  assert.equal(calls[2].auth, undefined);
  assert.equal(calls[1].method, "GET");
  const query = new URL(upstream + calls[2].url).searchParams;
  assert.equal(query.get("guests"), "2");
  assert.equal(query.get("rooms"), "1");
  assert.equal(modelRequest.response_format.type, "json_object");
  assert.equal(JSON.parse(modelRequest.messages[1].content).today, "2030-01-10");
});
test("upstream failure is sanitized; model endpoint never falls back to invented rooms", async t => {
  const base = await fixtureServer(t, (_req, res) => {
    res.statusCode = 500;
    res.end("sensitive upstream detail");
  });
  const client = createHotelClient(config({ hotelBaseUrl: base }));
  await assert.rejects(client.hotels(), error => error.code === "HOTEL_UNAVAILABLE" && !error.message.includes("sensitive"));
  await assert.rejects(
    requestJson(base, {}, { timeoutMs: 500, label: "LLM" }),
    error => error.code === "LLM_UNAVAILABLE",
  );
});
test("upstream timeout covers delayed response", async t => {
  const base = await fixtureServer(t, () => {});
  await assert.rejects(
    requestJson(base, {}, { timeoutMs: 50, label: "HOTEL" }),
    error => error.code === "HOTEL_TIMEOUT" && error.status === 504,
  );
});
test("invalid upstream money and invalid hotel shapes are rejected", async () => {
  for (const value of [-1, null, "", "NaN", 1.2]) {
    const client = createHotelClient(config(), async () => json([{ ...room, pricePerNight: value }]));
    await assert.rejects(client.availability(baseFilters), error => error.code === "HOTEL_INVALID_RESPONSE");
  }
  const client = createHotelClient(config(), async () => json({ hotels }));
  await assert.rejects(client.hotels(), error => error.code === "HOTEL_INVALID_RESPONSE");
});
test("outbound redirects and unbounded payloads are rejected", async t => {
  const base = await fixtureServer(t, (_req, res) => {
    res.writeHead(302, { Location: "http://127.0.0.1:1/private" });
    res.end();
  });
  await assert.rejects(requestJson(base, {}, { timeoutMs: 500, label: "LLM" }), error => error.code === "LLM_INVALID_RESPONSE");
  await assert.rejects(requestJson("https://example.test", {}, {
    timeoutMs: 500, label: "LLM", limit: 10, fetchImpl: async () => json({ value: "x".repeat(100) }),
  }), error => error.code === "LLM_INVALID_RESPONSE");
});
test("config rejects unsafe exposure, partial model config and insecure remote model URLs", () => {
  assert.throws(() => loadConfig({ AI_HOST: "0.0.0.0" }), /AI_SERVICE_TOKEN/);
  assert.throws(() => loadConfig({ AI_SERVICE_TOKEN: "short" }), /32/);
  assert.throws(() => loadConfig({ LLM_API_KEY: "key" }), /LLM_MODEL/);
  assert.throws(() => loadConfig({ LLM_BASE_URL: "http://remote.example/v1" }), /HTTPS/);
  assert.throws(() => loadConfig({ HOTEL_API_URL: "https://user:pass@example.test" }), /HTTPS/);
  assert.throws(() => loadConfig({ AI_TIMEZONE: "invalid-zone" }), /AI_TIMEZONE/);
  assert.equal(loadConfig({ AI_HOST: "0.0.0.0", AI_SERVICE_TOKEN: "x".repeat(32) }).host, "0.0.0.0");
});
test("relative-day reference uses configured timezone instead of host time", () => {
  assert.equal(todayIn("Asia/Bangkok", new Date("2030-01-10T18:00:00Z")), "2030-01-11");
});
