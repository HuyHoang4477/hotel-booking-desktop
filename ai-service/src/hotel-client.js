import { requestJson } from "./http-client.js";
import { AppError } from "./errors.js";

function invalid() { throw new AppError(502, "HOTEL_INVALID_RESPONSE", "Dữ liệu khách sạn không hợp lệ."); }
const id = value => Number.isSafeInteger(value) && value > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
function validDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function money(value) {
  if (!["number", "string"].includes(typeof value) || value === "") invalid();
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1000000000000) invalid();
  return amount;
}
export function createHotelClient(config, fetchImpl = fetch) {
  async function get(path, query, accessToken) {
    const url = new URL(config.hotelBaseUrl + path);
    for (const [key, value] of Object.entries(query || {})) if (value !== undefined) url.searchParams.set(key, value);
    const result = await requestJson(url, { method: "GET", headers: { Accept: "application/json", ...(accessToken ? { Authorization: "Bearer " + accessToken } : {}) } },
      { timeoutMs: config.hotelTimeoutMs, label: "HOTEL", fetchImpl, preserveAuth: Boolean(accessToken) });
    if (Array.isArray(result) && result.length > 5000) invalid();
    return result;
  }
  function list(result) {
    if (!Array.isArray(result)) invalid();
    return result;
  }
  function token(value) {
    if (typeof value !== "string" || value.length < 1 || value.length > 8192 || /[\r\n]/.test(value)) {
      throw new AppError(401, "AUTH_REQUIRED", "Vui lòng đăng nhập để sử dụng tính năng này.");
    }
    return value;
  }
  return {
    async session(accessToken) {
      const row = await get("/api/auth/me", undefined, token(accessToken));
      if (!row || !id(row.userId) || !["ROLE_GUEST", "ROLE_STAFF", "ROLE_ADMIN"].includes(row.role) ||
          (row.assignedHotelId != null && !id(row.assignedHotelId))) invalid();
      return { userId: row.userId, role: row.role, assignedHotelId: row.assignedHotelId ?? null };
    },
    async bookings(hotelId, accessToken) {
      const rows = list(await get("/api/admin/bookings", { hotelId }, token(accessToken)));
      return rows.map(row => {
        if (!row || !id(row.id) || typeof row.code !== "string" || typeof row.roomTypeName !== "string" ||
            typeof row.hotelName !== "string" || !validDate(row.checkIn) || !validDate(row.checkOut) ||
            !["PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "CANCELLED", "EXPIRED"].includes(row.status) ||
            !id(row.guestCount)) invalid();
        return { id: row.id, code: row.code, roomTypeName: row.roomTypeName, hotelName: row.hotelName,
          checkIn: row.checkIn, checkOut: row.checkOut, guestCount: row.guestCount, status: row.status };
      });
    },
    async occupancy(input, accessToken) {
      const row = await get("/api/reports/occupancy", input, token(accessToken));
      if (!row || row.hotelId !== input.hotelId || typeof row.hotelName !== "string" ||
          row.from !== input.from || row.to !== input.to || row.groupBy !== input.groupBy || !Array.isArray(row.periods)) invalid();
      const labels = new Set();
      const periods = row.periods.map(period => {
        if (!period || typeof period.periodLabel !== "string" || labels.has(period.periodLabel) ||
            !count(period.totalRoomNights) || !count(period.bookedRoomNights) || period.bookedRoomNights > period.totalRoomNights ||
            typeof period.occupancyRate !== "number" || !Number.isFinite(period.occupancyRate) ||
            period.occupancyRate < 0 || period.occupancyRate > 100) invalid();
        labels.add(period.periodLabel);
        const expected = period.totalRoomNights ? period.bookedRoomNights * 100 / period.totalRoomNights : 0;
        if (Math.abs(expected - period.occupancyRate) > 0.011) invalid();
        return { periodLabel: period.periodLabel, totalRoomNights: period.totalRoomNights,
          bookedRoomNights: period.bookedRoomNights, occupancyRate: period.occupancyRate };
      });
      return { hotelId: row.hotelId, hotelName: row.hotelName, from: row.from, to: row.to, groupBy: row.groupBy, periods };
    },
    async summary(accessToken) {
      const row = await get("/api/admin/dashboard/summary", undefined, token(accessToken));
      if (!row || ["totalBookingsToday", "totalBookingsAll", "confirmedBookingsToday", "pendingBookingsToday",
        "totalHotels", "totalRooms", "totalUsers"].some(key => !count(row[key]))) invalid();
      return Object.fromEntries([
        ...["totalBookingsToday", "totalBookingsAll", "confirmedBookingsToday", "pendingBookingsToday", "totalHotels", "totalRooms", "totalUsers"]
          .map(key => [key, row[key]]),
        ["revenueToday", money(row.revenueToday)], ["revenueThisMonth", money(row.revenueThisMonth)],
      ]);
    },
    async roomTypes() {
      return list(await get("/api/room-types")).map(row => {
        if (!row || !id(row.id) || !id(row.hotelId) || typeof row.name !== "string" || typeof row.hotelName !== "string" ||
            !id(row.maxOccupancy) || !id(row.standardOccupancy) || (row.description != null && typeof row.description !== "string")) invalid();
        return { id: row.id, hotelId: row.hotelId, name: row.name, hotelName: row.hotelName,
          description: row.description || "", maxOccupancy: row.maxOccupancy, standardOccupancy: row.standardOccupancy,
          basePricePerNight: money(row.basePricePerNight) };
      });
    },
    async hotels() {
      return list(await get("/api/hotels")).map(row => {
        if (!row || !id(row.id) || typeof row.name !== "string" || typeof row.address !== "string" ||
            typeof row.active !== "boolean") invalid();
        return { id: row.id, name: row.name, address: row.address, active: row.active };
      });
    },
    async availability(input) {
      const rows = list(await get("/api/availability/search", {
        checkIn: input.checkIn, checkOut: input.checkOut,
        guests: input.guests, rooms: input.rooms, hotelId: input.hotelId,
      }));
      return rows.map(row => {
        if (!row || !id(row.hotelId) || !id(row.roomTypeId) ||
            typeof row.hotelName !== "string" || typeof row.roomTypeName !== "string" ||
            !count(row.availableRooms) || !id(row.maxOccupancy) || !id(row.standardOccupancy) || !id(row.nights)) invalid();
        return {
          hotelId: row.hotelId, hotelName: row.hotelName,
          roomTypeId: row.roomTypeId, roomTypeName: row.roomTypeName,
          standardOccupancy: row.standardOccupancy, maxOccupancy: row.maxOccupancy,
          availableRooms: row.availableRooms, nights: row.nights,
          pricePerNight: money(row.pricePerNight), totalPrice: money(row.totalPrice),
        };
      });
    },
  };
}
