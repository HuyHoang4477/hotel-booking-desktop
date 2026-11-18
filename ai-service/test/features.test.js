import test from "node:test";
import assert from "node:assert/strict";
import { createAssistant } from "../src/assistant.js";
import { createHotelClient } from "../src/hotel-client.js";
import { createIntentExtractor } from "../src/intent.js";
import { config, NOW, baseFilters, hotels, room, intent, completion, json } from "./helpers.js";

const secondRoom = { ...room, roomTypeId: 12, roomTypeName: "Suite", maxOccupancy: 5, pricePerNight: 1200000, totalPrice: 2400000 };
const types = [room, secondRoom].map(row => ({
  id: row.roomTypeId, hotelId: row.hotelId, hotelName: row.hotelName, name: row.roomTypeName,
  standardOccupancy: row.standardOccupancy, maxOccupancy: row.maxOccupancy, basePricePerNight: row.pricePerNight, description: "Mô tả từ khách sạn",
}));
const bookings = [
  { id: 1, code: "A1", roomTypeName: "Deluxe", hotelName: "LuxStay", checkIn: "2030-01-10", checkOut: "2030-01-12", guestCount: 2, status: "CONFIRMED" },
  { id: 2, code: "A2", roomTypeName: "Suite", hotelName: "LuxStay", checkIn: "2030-01-08", checkOut: "2030-01-10", guestCount: 3, status: "CHECKED_IN" },
  { id: 3, code: "A3", roomTypeName: "Deluxe", hotelName: "LuxStay", checkIn: "2030-01-10", checkOut: "2030-01-12", guestCount: 2, status: "CANCELLED" },
  { id: 4, code: "A4", roomTypeName: "Deluxe", hotelName: "LuxStay", checkIn: "2030-01-10", checkOut: "2030-01-12", guestCount: 2, status: "PENDING_PAYMENT" },
];
const primary = { hotelId: 1, hotelName: "LuxStay", from: "2029-11-01", to: "2029-12-31", groupBy: "MONTH", periods: [
  { periodLabel: "2029-11", totalRoomNights: 100, bookedRoomNights: 100, occupancyRate: 100 },
  { periodLabel: "2029-12", totalRoomNights: 400, bookedRoomNights: 0, occupancyRate: 0 },
] };
function fixture(overrides = {}, extractor = async () => intent()) {
  const calls = [];
  const hotelClient = {
    hotels: async () => hotels, roomTypes: async () => types, availability: async () => [room, secondRoom],
    session: async token => {
      if (!token) throw Object.assign(new Error("auth"), { status: 401 });
      return { userId: 1, role: token === "admin" ? "ROLE_ADMIN" : token === "guest" ? "ROLE_GUEST" : "ROLE_STAFF", assignedHotelId: 1 };
    },
    bookings: async (hotelId, token) => { calls.push({ hotelId, token }); return bookings; },
    occupancy: async input => input.from === primary.from ? primary : { ...primary, ...input, periods: [{ periodLabel: "2029-10", totalRoomNights: 100, bookedRoomNights: 50, occupancyRate: 50 }] },
    summary: async () => ({ totalBookingsToday: 4, totalBookingsAll: 10, revenueToday: 1000000, revenueThisMonth: 9000000, totalHotels: 2, totalRooms: 20, totalUsers: 5 }),
    ...overrides,
  };
  return { calls, assistant: createAssistant({ config: config(), hotelClient, extractIntent: extractor, now: () => NOW }) };
}
test("comparison shows real differences and chooses price or capacity deterministically", async () => {
  const { assistant } = fixture();
  const cheap = await assistant.compare({ filters: baseFilters, roomTypeIds: [11, 12], preference: "price" });
  assert.equal(cheap.kind, "comparison");
  assert.equal(cheap.comparison.recommendedRoomTypeId, 11);
  assert.match(JSON.stringify(cheap.table), /2.400.000/);
  const spacious = await assistant.compare({ filters: baseFilters, roomTypeIds: [11, 12], preference: "capacity" });
  assert.equal(spacious.comparison.recommendedRoomTypeId, 12);
  const budget = await assistant.compare({ filters: { ...baseFilters, maxPricePerNight: 900000 }, roomTypeIds: [11, 12], preference: "capacity" });
  assert.equal(budget.comparison.recommendedRoomTypeId, 11);
  assert.equal(budget.rooms.find(row => row.roomTypeId === 12).withinBudget, false);
});
test("comparison never substitutes unavailable or inactive selections", async () => {
  const { assistant } = fixture({ availability: async () => [room] });
  const result = await assistant.compare({ filters: baseFilters, roomTypeIds: [11, 12] });
  assert.deepEqual(result.comparison.unavailableRoomTypeIds, [12]);
  assert.deepEqual(result.rooms.map(row => row.roomTypeId), [11]);
  assert.equal((await assistant.compare({ filters: baseFilters, roomTypeIds: [11, 999] })).kind, "no_results");
});
test("comparison asks for selected IDs and dates rather than guessing", async () => {
  const { assistant } = fixture();
  const result = await assistant.compare({ filters: {}, roomTypeIds: [11] });
  assert.equal(result.kind, "clarification");
  assert.ok(result.missing.includes("checkIn"));
  await assert.rejects(assistant.compare({ filters: baseFilters, roomTypeIds: [11, "12"] }), error => error.status === 400);
});
test("staff scope comes from verified backend session; guest and cross-hotel attempts are denied", async () => {
  const { assistant, calls } = fixture();
  await assert.rejects(assistant.staff({ hotelId: 2 }, "staff"), error => error.status === 403);
  await assert.rejects(assistant.staff({}, "guest"), error => error.status === 403);
  assert.equal(calls.length, 0);
  const result = await assistant.staff({ task: "summary" }, "staff");
  assert.equal(result.state.staff.hotelId, 1);
  assert.equal(calls[0].token, "staff");
  assert.match(result.answer, /1 đơn chờ nhận phòng/);
  assert.match(result.answer, /1 đơn cần trả phòng/);
  assert.match(result.answer, /1 đơn chờ thanh toán/);
  assert.match(result.answer, /số đơn, không phải số khách/);
});
test("staff tasks exclude cancellations and expose only operational fields", async () => {
  const { assistant } = fixture();
  const result = await assistant.staff({ task: "arrivals" }, "staff");
  assert.equal(result.table.rows.length, 1);
  assert.equal(result.table.rows[0][0], "A1");
  assert.ok(!JSON.stringify(result).includes("A3"));
  assert.equal((await assistant.staff({ task: "inhouse", date: "2029-10-01" }, "staff")).kind, "clarification");
});
test("unassigned staff and admin without hotel cannot fetch arbitrary bookings", async () => {
  const { assistant } = fixture({ session: async () => ({ role: "ROLE_STAFF", assignedHotelId: null }) });
  await assert.rejects(assistant.staff({}, "staff"), error => error.code === "HOTEL_NOT_ASSIGNED");
  const { assistant: admin, calls } = fixture();
  assert.equal((await admin.staff({}, "admin")).kind, "clarification");
  assert.equal(calls.length, 0);
});
test("occupancy comparison uses weighted rates and percentage points, with historical dates allowed", async () => {
  const { assistant } = fixture();
  const result = await assistant.report({ hotelId: 1, from: primary.from, to: primary.to, compareFrom: "2029-10-01", compareTo: "2029-10-31" }, "admin");
  assert.equal(result.comparison.primary.occupancyRate, 20);
  assert.equal(result.comparison.secondary.occupancyRate, 50);
  assert.equal(result.comparison.differencePercentagePoints, -30);
  assert.match(result.answer, /thấp hơn 30.00 điểm phần trăm/);
});
test("reports reject staff/guest privileges and clarify incomplete or unsupported scope", async () => {
  const { assistant } = fixture();
  await assert.rejects(assistant.report({ metric: "overview" }, "staff"), error => error.status === 403);
  await assert.rejects(assistant.report({ metric: "revenue" }, "guest"), error => error.status === 403);
  assert.equal((await assistant.report({ hotelId: 1 }, "admin")).kind, "clarification");
  assert.equal((await assistant.report({ metric: "revenue", hotelId: 1 }, "admin")).kind, "clarification");
  await assert.rejects(assistant.report({ from: "2029-02-30" }, "admin"), error => error.status === 400);
});
test("empty occupancy is unknown, never a fictitious zero or a comparison conclusion", async () => {
  const { assistant } = fixture({ occupancy: async input => ({ ...primary, ...input, periods: [] }) });
  const result = await assistant.report({ hotelId: 1, from: primary.from, to: primary.to, compareFrom: "2029-10-01", compareTo: "2029-10-31" }, "admin");
  assert.equal(result.comparison.primary.occupancyRate, null);
  assert.equal(result.comparison.differencePercentagePoints, null);
  assert.match(result.answer, /Chưa đủ dữ liệu/);
});
test("revenue explains backend booking-creation basis instead of claiming settled payments", async () => {
  const { assistant } = fixture();
  const result = await assistant.report({ metric: "revenue", period: "today" }, "admin");
  assert.match(result.answer, /1.000.000/);
  assert.match(result.answer, /theo ngày tạo đơn/);
  assert.match(result.answer, /không phải số đối soát/);
});
test("model routes comparison/staff/reports, but never receives user access token", async () => {
  for (const [name, extra] of [
    ["compare", { comparison: { roomTypeIds: [11, 12], preference: "price" } }],
    ["staff", { staff: { task: "summary", hotelId: 1 } }],
    ["report", { report: { metric: "revenue", period: "today" } }],
  ]) {
    let modelInput;
    const extract = createIntentExtractor(config({ llmApiKey: "model-key", llmModel: "model" }), async (_url, options) => {
      modelInput = options.body; return json(completion(intent({ intent: name, ...extra })));
    });
    const { assistant } = fixture({}, extract);
    const result = await assistant.chat({ message: "Câu hỏi kiểm thử" }, "admin");
    assert.equal(result.kind, name === "compare" ? "comparison" : name);
    assert.ok(!modelInput.includes("x-hotel-access-token"));
    assert.ok(!modelInput.includes("A1"));
  }
});
test("private client validates real session and preserves backend auth failures", async () => {
  const cfg = config();
  for (const status of [401, 403]) {
    const client = createHotelClient(cfg, async () => json({ message: "private secret" }, status));
    await assert.rejects(client.session("token"), error => error.status === status && !error.message.includes("private secret"));
  }
  const client = createHotelClient(cfg);
  await assert.rejects(client.session(undefined), error => error.code === "AUTH_REQUIRED");
});
test("private report data shape and rate are validated before computing summaries", async () => {
  const bad = { ...primary, periods: [{ periodLabel: "2029-11", totalRoomNights: 100, bookedRoomNights: 20, occupancyRate: 80 }] };
  const client = createHotelClient(config(), async () => json(bad));
  await assert.rejects(client.occupancy({ hotelId: 1, from: primary.from, to: primary.to, groupBy: "MONTH" }, "token"),
    error => error.code === "HOTEL_INVALID_RESPONSE");
});
test("chat round-trips search choices and policy unknowns without inventing hotel rules", async () => {
  const { assistant } = fixture();
  const search = await assistant.search(baseFilters);
  assert.equal(search.state.choices.length, 2);
  const faq = fixture({}, async () => intent({ intent: "faq", topic: "policies" })).assistant;
  const result = await faq.chat({ message: "Nhận phòng lúc 8 giờ có miễn phí không?", context: search.state });
  assert.match(result.answer, /chưa có chính sách được duyệt/);
});
