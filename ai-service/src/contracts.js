import { badRequest } from "./errors.js";
import { FILTER_KEYS, filters, onlyKeys, date, text } from "./validation.js";

export const STAFF_TASKS = ["summary", "arrivals", "departures", "inhouse", "pending"];
export function positiveId(value, name = "hotelId") {
  if (!Number.isSafeInteger(value) || value < 1) throw badRequest(name + " không hợp lệ.");
  return value;
}
export function comparisonRequest(value = {}) {
  onlyKeys(value, ["roomTypeIds", "preference"], "comparison");
  const ids = value.roomTypeIds ?? [];
  if (!Array.isArray(ids) || ids.length > 3) throw badRequest("Chọn tối đa 3 loại phòng để so sánh.");
  const roomTypeIds = [...new Set(ids.map(id => positiveId(id, "roomTypeId")))];
  const preference = value.preference ?? "price";
  if (!["price", "capacity"].includes(preference)) throw badRequest("preference phải là price hoặc capacity.");
  return { roomTypeIds, preference };
}
export function staffRequest(value = {}) {
  onlyKeys(value, ["hotelId", "date", "task"], "staff");
  const result = { task: value.task ?? "summary" };
  if (!STAFF_TASKS.includes(result.task)) throw badRequest("Tác vụ lễ tân không được hỗ trợ.");
  if (value.hotelId != null) result.hotelId = positiveId(value.hotelId);
  if (value.date != null) result.date = date(value.date, "date");
  return result;
}
export function reportRequest(value = {}) {
  onlyKeys(value, ["hotelId", "metric", "period", "from", "to", "compareFrom", "compareTo", "groupBy"], "report");
  const result = { metric: value.metric ?? "occupancy", groupBy: value.groupBy ?? "MONTH", period: value.period ?? "this_month" };
  if (!["occupancy", "revenue", "overview"].includes(result.metric)) throw badRequest("Chỉ hỗ trợ công suất, doanh thu tổng hợp và tổng quan.");
  if (!["MONTH", "QUARTER", "YEAR"].includes(result.groupBy)) throw badRequest("groupBy không hợp lệ.");
  if (!["today", "this_month"].includes(result.period)) throw badRequest("period không hợp lệ.");
  if (value.hotelId != null) result.hotelId = positiveId(value.hotelId);
  for (const key of ["from", "to", "compareFrom", "compareTo"]) if (value[key] != null) result[key] = date(value[key], key);
  for (const [start, end] of [["from", "to"], ["compareFrom", "compareTo"]]) {
    if (result[start] && result[end]) {
      const days = (Date.parse(result[end]) - Date.parse(result[start])) / 86400000;
      if (days <= 0 || days > 365) throw badRequest("Khoảng báo cáo phải từ 2 đến 366 ngày (bao gồm ngày đầu/cuối).");
    }
  }
  return result;
}
export function readContext(value = {}, options = {}) {
  onlyKeys(value, [...FILTER_KEYS, "choices", "comparison", "staff", "report"], "context");
  const result = filters(Object.fromEntries(Object.entries(value).filter(([key]) => FILTER_KEYS.includes(key))), options);
  if (value.choices !== undefined) {
    if (!Array.isArray(value.choices) || value.choices.length > 3) throw badRequest("context.choices không hợp lệ.");
    result.choices = value.choices.map(item => {
      onlyKeys(item, ["roomTypeId", "name", "hotelName"], "choice");
      return { roomTypeId: positiveId(item.roomTypeId, "roomTypeId"), name: text(item.name, "name", 200), hotelName: text(item.hotelName, "hotelName", 200) };
    });
  }
  if (value.comparison !== undefined) result.comparison = comparisonRequest(value.comparison);
  if (value.staff !== undefined) result.staff = staffRequest(value.staff);
  if (value.report !== undefined) result.report = reportRequest(value.report);
  return result;
}
export function searchContext(context) {
  return Object.fromEntries(Object.entries(context).filter(([key]) => FILTER_KEYS.includes(key)));
}
