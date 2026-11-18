import { badRequest } from "./errors.js";

export const FILTER_KEYS = [
  "location", "hotelId", "checkIn", "checkOut", "guests", "rooms", "maxPricePerNight", "maxTotalPrice",
];
export function object(value, name = "body") {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw badRequest(name + " phải là object.");
  return value;
}
export function onlyKeys(value, keys, name = "body") {
  object(value, name);
  if (Object.keys(value).some(key => !keys.includes(key))) throw badRequest(name + " chứa trường không được hỗ trợ.");
}
export function text(value, name, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw badRequest(name + " không hợp lệ.");
  return value.trim();
}
export function todayIn(timezone, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = type => parts.find(part => part.type === type).value;
  return get("year") + "-" + get("month") + "-" + get("day");
}
export function date(value, name) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw badRequest(name + " cần định dạng YYYY-MM-DD.");
  const parsed = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw badRequest(name + " không hợp lệ.");
  return value;
}
export function filters(value = {}, { timezone = "Asia/Bangkok", now = new Date() } = {}) {
  onlyKeys(value, FILTER_KEYS, "filters");
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === null) continue;
    if (key === "location") result[key] = text(item, key, 120);
    else if (key === "checkIn" || key === "checkOut") result[key] = date(item, key);
    else if (["hotelId", "guests", "rooms"].includes(key)) {
      const max = key === "hotelId" ? Number.MAX_SAFE_INTEGER : key === "guests" ? 30 : 10;
      if (!Number.isSafeInteger(item) || item < 1 || item > max) throw badRequest(key + " cần là số nguyên từ 1 đến " + max + ".");
      result[key] = item;
    } else {
      if (typeof item !== "number" || !Number.isSafeInteger(item) || item < 0 || item > 1000000000000) {
        throw badRequest(key + " cần là số tiền VND nguyên không âm.");
      }
      result[key] = item;
    }
  }
  if (result.checkIn && result.checkIn < todayIn(timezone, now)) throw badRequest("Ngày nhận phòng không được ở quá khứ.");
  if (result.checkIn && result.checkOut) {
    const nights = (Date.parse(result.checkOut) - Date.parse(result.checkIn)) / 86400000;
    if (nights <= 0 || nights > 365) throw badRequest("Ngày trả phải sau ngày nhận, tối đa 365 đêm.");
  }
  return result;
}
export function normalize(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").replace(/[đĐ]/g, "d")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
