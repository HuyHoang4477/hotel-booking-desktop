// Read-only desktop smoke harness. All hotel/user/report data below is synthetic.
// Run after npm run build: node ai-service/scripts/desktop-smoke.js [--preview]
import { createServer as createHttpServer } from "node:http";
import { createServer as netServer } from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";
import { createHotelClient } from "../src/hotel-client.js";
import { createIntentExtractor } from "../src/intent.js";
import { createAssistant } from "../src/assistant.js";
import { createServer } from "../src/server.js";
import { todayIn } from "../src/validation.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const runtime = fileURLToPath(new URL("../../runtime/", import.meta.url));
if (!existsSync(runtime + "server.js")) throw new Error("Run npm run build first.");
const today = todayIn("Asia/Bangkok");
const shift = days => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
const hotel = { id: 1, name: "LuxStay Đà Nẵng · dữ liệu kiểm thử", address: "Đà Nẵng", active: true };
const types = [
  { id: 11, hotelId: 1, hotelName: hotel.name, name: "Deluxe", description: "Mô tả phòng dùng để kiểm thử giao diện.", standardOccupancy: 2, maxOccupancy: 3, basePricePerNight: 800000 },
  { id: 12, hotelId: 1, hotelName: hotel.name, name: "Suite", description: "Phòng rộng hơn trong dữ liệu kiểm thử.", standardOccupancy: 2, maxOccupancy: 5, basePricePerNight: 1200000 },
];
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const tokens = new Map();
for (const [index, role] of ["GUEST", "STAFF", "ADMIN"].entries()) {
  const token = encode({ alg: "HS256" }) + "." + encode({
    uid: index + 1, sub: role.toLowerCase() + "@fixture.test", role: "ROLE_" + role,
    hid: 1, type: "ACCESS", exp: Math.floor(Date.now() / 1000) + 3600,
  }) + ".fixture";
  tokens.set(role, token);
}
const backend = createHttpServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const token = req.headers.authorization?.replace("Bearer ", "");
  const role = [...tokens].find(([, value]) => value === token)?.[0];
  const send = (data, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(data)); };
  if (url.pathname === "/api/hotels") return send([hotel]);
  if (url.pathname === "/api/room-types") return send(types);
  if (url.pathname === "/api/availability/search") {
    const nights = (Date.parse(url.searchParams.get("checkOut")) - Date.parse(url.searchParams.get("checkIn"))) / 86400000;
    return send(types.map(type => ({ hotelId: 1, hotelName: hotel.name, roomTypeId: type.id, roomTypeName: type.name,
      standardOccupancy: type.standardOccupancy, maxOccupancy: type.maxOccupancy, availableRooms: 4,
      nights, pricePerNight: type.basePricePerNight, totalPrice: type.basePricePerNight * nights })));
  }
  if (!role) return send({}, 401);
  if (url.pathname === "/api/auth/me") return send({ userId: ["GUEST", "STAFF", "ADMIN"].indexOf(role) + 1, email: role.toLowerCase() + "@fixture.test", role: "ROLE_" + role, assignedHotelId: 1 });
  if (role === "GUEST") return send({}, 403);
  if (url.pathname === "/api/admin/bookings") return send([{
    id: 1, code: "FIXTURE-001", roomTypeName: "Deluxe", hotelName: hotel.name,
    checkIn: today, checkOut: shift(2), guestCount: 2, status: "CONFIRMED",
  }]);
  if (role !== "ADMIN") return send({}, 403);
  if (url.pathname === "/api/reports/occupancy") return send({
    hotelId: 1, hotelName: hotel.name, from: url.searchParams.get("from"), to: url.searchParams.get("to"), groupBy: url.searchParams.get("groupBy"),
    periods: [{ periodLabel: url.searchParams.get("from").slice(0, 7), totalRoomNights: 100, bookedRoomNights: 30, occupancyRate: 30 }],
  });
  if (url.pathname === "/api/admin/dashboard/summary") return send({
    totalBookingsToday: 1, totalBookingsAll: 3, confirmedBookingsToday: 1, pendingBookingsToday: 0,
    revenueToday: 1600000, revenueThisMonth: 8000000, totalHotels: 1, totalRooms: 8, totalUsers: 3,
  });
  send({}, 404);
});
await new Promise(resolve => backend.listen(0, "127.0.0.1", resolve));
const backendUrl = "http://127.0.0.1:" + backend.address().port;
const config = loadConfig({ HOTEL_API_URL: backendUrl, AI_SERVICE_TOKEN: "fixture-service-token-".repeat(3) });
const assistant = createAssistant({ config, hotelClient: createHotelClient(config), extractIntent: createIntentExtractor(config) });
const ai = createServer({ config, assistant });
await new Promise(resolve => ai.listen(0, "127.0.0.1", resolve));
const serviceUrl = "http://127.0.0.1:" + ai.address().port;
const portProbe = netServer();
await new Promise(resolve => portProbe.listen(0, "127.0.0.1", resolve));
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
const webUrl = "http://127.0.0.1:" + port;
const child = spawn(process.execPath, [runtime + "server.js"], { cwd: runtime, windowsHide: true,
  env: { ...process.env, NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: String(port),
    DESKTOP_RUNTIME: "0", HOTEL_API_URL: backendUrl, AI_SERVICE_URL: serviceUrl, AI_SERVICE_TOKEN: config.token },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", chunk => process.stdout.write(chunk));
child.stderr.on("data", chunk => process.stderr.write(chunk));
let stopped = false;
async function stop() {
  if (stopped) return; stopped = true;
  child.kill();
  ai.closeAllConnections(); backend.closeAllConnections();
  await Promise.all([new Promise(resolve => ai.close(resolve)), new Promise(resolve => backend.close(resolve))]);
}
process.once("SIGINT", () => void stop());
process.once("SIGTERM", () => void stop());
try {
  for (let attempt = 0; attempt < 120; attempt++) {
    try { if ((await fetch(webUrl + "/api/ai/status")).ok) break; } catch {}
    if (attempt === 119) throw new Error("Next.js preview did not start");
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  const page = await fetch(webUrl + "/desktop/assistant");
  assert.equal(page.status, 200); assert.match(await page.text(), /Trợ lý LuxStay/);
  const call = async (action, body, role, expected = 200) => {
    const response = await fetch(webUrl + "/api/ai/" + action, {
      method: "POST", headers: { "Content-Type": "application/json", Origin: webUrl,
        ...(role ? { Cookie: "hbs_access_token=" + tokens.get(role) } : {}) },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data));
    console.log("PASS Next.js " + action + " / " + (role || "public") + " / " + expected);
    return data;
  };
  const filters = { location: "Đà Nẵng", checkIn: shift(7), checkOut: shift(9), guests: 2, rooms: 1 };
  assert.equal((await call("search", { filters })).rooms.length, 2);
  assert.equal((await call("compare", { filters, roomTypeIds: [11, 12] })).comparison.recommendedRoomTypeId, 11);
  assert.equal((await call("faq", { topic: "payment" })).kind, "faq");
  assert.equal((await call("staff", { task: "arrivals" }, "STAFF")).table.rows[0][0], "FIXTURE-001");
  await call("staff", { hotelId: 2 }, "STAFF", 403);
  await call("reports", { metric: "overview" }, "STAFF", 403);
  await call("reports", { metric: "occupancy", hotelId: 1, from: shift(-30), to: shift(-1), compareFrom: shift(-60), compareTo: shift(-31) }, "ADMIN");
  await call("reports", { metric: "revenue" }, "ADMIN");
  await call("chat", { message: "Tìm phòng" }, undefined, 503);
  await call("staff", {}, undefined, 401);
  console.log("Desktop AI smoke passed. Fixture only; no real backend or AI API calls.");
  if (process.argv.includes("--preview")) {
    console.log("PREVIEW_URL=" + webUrl + "/desktop/assistant");
    console.log("SEARCH_DATES=" + filters.checkIn + " to " + filters.checkOut);
    console.log("Preview automatically stops after 10 minutes.");
    const timer = setTimeout(() => void stop(), 600000);
    await once(child, "exit"); clearTimeout(timer);
  }
} finally { await stop(); }
