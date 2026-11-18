import { createServer } from "node:http";
import { once } from "node:events";
import { loadConfig } from "../src/config.js";

export const NOW = new Date("2030-01-10T03:00:00Z");
export const baseFilters = { location: "Đà Nẵng", checkIn: "2030-02-01", checkOut: "2030-02-03", guests: 2, rooms: 1 };
export const hotels = [
  { id: 1, name: "LuxStay Đà Nẵng", address: "Đà Nẵng", active: true },
  { id: 2, name: "LuxStay Hà Nội", address: "Hà Nội", active: true },
  { id: 3, name: "Đà Nẵng đóng cửa", address: "Đà Nẵng", active: false },
];
export const room = {
  hotelId: 1, hotelName: "LuxStay Đà Nẵng", roomTypeId: 11, roomTypeName: "Deluxe",
  standardOccupancy: 2, maxOccupancy: 3, availableRooms: 4, nights: 2,
  pricePerNight: 800000, totalPrice: 1600000,
};
export function config(overrides = {}) {
  return { ...loadConfig({}), ...overrides };
}
export function intent(overrides = {}) {
  return {
    intent: "search", filters: {
      location: null, hotelId: null, checkIn: null, checkOut: null, guests: null, rooms: null,
      maxPricePerNight: null, maxTotalPrice: null, ...baseFilters,
    }, topic: null, unsupported: [], ...overrides,
  };
}
export function completion(parsed) {
  return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify(parsed) } }] };
}
export function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}
export async function listen(server, t) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return "http://127.0.0.1:" + server.address().port;
}
export async function fixtureServer(t, handler) {
  const server = createServer(handler);
  return listen(server, t);
}
