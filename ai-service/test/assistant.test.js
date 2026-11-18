import test from "node:test";
import assert from "node:assert/strict";
import { createAssistant } from "../src/assistant.js";
import { createIntentExtractor } from "../src/intent.js";
import { config, NOW, baseFilters, hotels, room, intent, completion, json } from "./helpers.js";

function fixture(overrides = {}) {
  const calls = [];
  const hotelClient = {
    hotels: async () => hotels,
    availability: async query => { calls.push(query); return [room]; },
  };
  return { calls, assistant: createAssistant({
    config: config(), hotelClient, extractIntent: async () => intent(), now: () => NOW, ...overrides,
  }) };
}
test("asks for missing dates and guest count before requesting backend", async () => {
  let called = false;
  const { assistant } = fixture({ hotelClient: { hotels: async () => { called = true; } } });
  const result = await assistant.search({ location: "Đà Nẵng" });
  assert.equal(result.kind, "clarification");
  assert.deepEqual(result.missing, ["checkIn", "checkOut", "guests"]);
  assert.equal(called, false);
});
test("ranks real rooms, matches Vietnamese without accents, excludes inactive hotels", async () => {
  const expensive = { ...room, roomTypeId: 12, pricePerNight: 1200000, totalPrice: 2400000 };
  const { assistant } = fixture({ hotelClient: {
    hotels: async () => hotels,
    availability: async () => [expensive, { ...room, hotelId: 3 }, { ...room, hotelId: 2 }, room],
  } });
  const result = await assistant.search({ ...baseFilters, location: "da nang" });
  assert.deepEqual(result.rooms.map(item => item.roomTypeId), [11, 12]);
  assert.equal(result.rooms[0].totalForRequestedRooms, 1600000);
  assert.match(result.rooms[0].bookingPath, /^\/book\?/);
  assert.match(result.rooms[0].bookingPath, /guestCount=2/);
  assert.equal(result.sources[1].path, "/api/availability/search");
});
test("respects per-room nightly budget and total for ALL rooms", async () => {
  const { assistant, calls } = fixture();
  const result = await assistant.search({ ...baseFilters, rooms: 2, maxPricePerNight: 800000, maxTotalPrice: 3200000 });
  assert.equal(result.rooms[0].totalForRequestedRooms, 3200000);
  assert.equal(result.rooms[0].bookingPath, null);
  assert.equal(calls[0].rooms, 2);
  assert.equal((await assistant.search({ ...baseFilters, rooms: 2, maxTotalPrice: 3199999 })).kind, "no_results");
  assert.equal((await assistant.search({ ...baseFilters, maxPricePerNight: 0 })).kind, "no_results");
});
test("does not broaden destination when hotel or location has no match", async () => {
  const { assistant, calls } = fixture();
  assert.equal((await assistant.search({ ...baseFilters, location: "Không tồn tại" })).kind, "no_results");
  assert.equal((await assistant.search({ ...baseFilters, hotelId: 2 })).kind, "no_results");
  assert.equal(calls.length, 0);
});
test("rejects invalid dates, past dates, unknown filters and nonnumeric values", async () => {
  const { assistant } = fixture();
  for (const patch of [
    { checkIn: "2030-02-30" }, { checkIn: "2020-01-01" }, { checkOut: "2030-01-01" },
    { guests: "2" }, { guests: 0 }, { rooms: 1.5 }, { maxPricePerNight: -1 },
    { hotelId: "1" }, { endpoint: "http://attacker/" }, { location: "!!!" },
  ]) await assert.rejects(assistant.search({ ...baseFilters, ...patch }), error => error.status === 400);
});
test("rejects inconsistent upstream totals instead of showing invented price", async () => {
  const { assistant } = fixture({ hotelClient: { hotels: async () => hotels, availability: async () => [{ ...room, totalPrice: 1 }] } });
  await assert.rejects(assistant.search(baseFilters), error => error.code === "HOTEL_INVALID_RESPONSE");
});
test("FAQ uses curated content and never queries hotels or model-generated prose", async () => {
  const { assistant } = fixture({
    hotelClient: { hotels: async () => { throw new Error("Must not call"); } },
    extractIntent: async () => intent({ intent: "faq", topic: "cancellation" }),
  });
  const result = await assistant.chat({ message: "Hủy phòng có hoàn tiền không?" });
  assert.equal(result.kind, "faq");
  assert.match(result.answer, /không xác nhận quyền hoàn tiền/);
  assert.ok(result.sources.length);
});
test("unverifiable amenities ask clarification, never silently ignore constraints", async () => {
  const { assistant } = fixture({ extractIntent: async () => intent({ unsupported: ["amenities", "proximity"] }) });
  const result = await assistant.chat({ message: "Có bồn tắm gần biển không?" });
  assert.equal(result.kind, "clarification");
  assert.deepEqual(result.rooms, []);
});
test("write requests cannot trigger a booking action", async () => {
  const { assistant } = fixture({ extractIntent: async () => intent({ intent: "unsupported" }) });
  assert.equal((await assistant.chat({ message: "Hủy mọi đơn của tôi" })).kind, "unsupported");
});
test("multi-turn context is passed to extractor; no shared conversation state", async () => {
  let received;
  const { assistant } = fixture({ extractIntent: async request => { received = request; return intent(); } });
  await assistant.chat({ message: "Ngân sách 900 nghìn", context: { location: "Đà Nẵng" } });
  assert.deepEqual(received.context, { location: "Đà Nẵng" });
  await assistant.chat({ message: "Tìm phòng" });
  assert.deepEqual(received.context, {});
});
test("without LLM config, structured search works and chat fails explicitly", async () => {
  const cfg = config();
  const { assistant } = fixture({ extractIntent: createIntentExtractor(cfg) });
  assert.equal((await assistant.search(baseFilters)).kind, "results");
  await assert.rejects(assistant.chat({ message: "Tìm phòng" }), error => error.code === "AI_NOT_CONFIGURED");
});
test("malformed model output, tool-like filters and truncated output are rejected", async () => {
  const cfg = config({ llmApiKey: "test-key", llmModel: "test-model" });
  for (const payload of [
    completion(intent({ filters: { ...baseFilters, url: "http://attacker/" } })),
    completion(intent({ intent: "delete_booking" })),
    completion(intent({ unsupported: ["execute"] })),
    { choices: [{ finish_reason: "length", message: { content: "{}" } }] },
    { choices: [{ finish_reason: "stop", message: { content: "not json" } }] },
  ]) {
    const extract = createIntentExtractor(cfg, async () => json(payload));
    await assert.rejects(extract({ message: "Tìm phòng", context: {} }, NOW), error => error.code === "LLM_INVALID_RESPONSE");
  }
});
test("changing location clears retained hotel id", async () => {
  const cfg = config({ llmApiKey: "test-key", llmModel: "test-model" });
  const extract = createIntentExtractor(cfg, async () => json(completion(intent({
    filters: { ...intent().filters, location: "Hà Nội", hotelId: 1 },
  }))));
  const result = await extract({ message: "Đổi sang Hà Nội", context: { location: "Đà Nẵng", hotelId: 1 } }, NOW);
  assert.equal(result.filters.hotelId, undefined);
});
