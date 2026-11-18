import { badRequest, AppError } from "./errors.js";
import { filters, onlyKeys, text, normalize } from "./validation.js";
import { faq } from "./knowledge.js";
import { readContext } from "./contracts.js";
import { createOperations } from "./operations.js";

const money = value => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
const LABELS = { location: "địa điểm hoặc khách sạn", checkIn: "ngày nhận phòng", checkOut: "ngày trả phòng", guests: "số khách mỗi phòng" };
const LIMITATIONS = {
  amenities: "tiện nghi", proximity: "khoảng cách đến biển/địa danh",
  accessibility: "điều kiện tiếp cận", other: "yêu cầu bổ sung",
};
function response(kind, answer, state, extra = {}) {
  return { kind, answer, state, rooms: [], sources: [], ...extra };
}
export function createAssistant({ config, hotelClient, extractIntent, now = () => new Date() }) {
  const validate = input => filters(input, { timezone: config.timezone, now: now() });
  const operations = createOperations({ config, hotelClient, now });
  async function search(input) {
    const state = { rooms: 1, ...validate(input) };
    const missing = ["checkIn", "checkOut", "guests"].filter(key => state[key] === undefined);
    if (!state.hotelId && !state.location) missing.unshift("location");
    if (missing.length) {
      return response("clarification", "Bạn cho biết thêm " + missing.map(key => LABELS[key]).join(", ") + " nhé.", state, { missing });
    }
    // Both current search and booking code interpret guests as guests per room.
    const hotels = await hotelClient.hotels();
    const words = state.location ? normalize(state.location).split(" ").filter(Boolean) : [];
    if (state.location && words.length === 0) throw badRequest("Địa điểm cần có chữ hoặc số.");
    const selected = hotels.filter(hotel => hotel.active &&
      (!state.hotelId || hotel.id === state.hotelId) &&
      (!words.length || words.every(word => normalize(hotel.name + " " + hotel.address).split(" ").includes(word))));
    if (!selected.length) {
      return response("no_results", "Chưa tìm thấy khách sạn đang hoạt động khớp địa điểm. Bạn thử tên khách sạn hoặc địa điểm khác nhé.", state);
    }
    // A single availability call; match only active hotels because upstream also returns inactive properties.
    const raw = await hotelClient.availability(state);
    const selectedIds = new Set(selected.map(hotel => hotel.id));
    const expectedNights = (Date.parse(state.checkOut) - Date.parse(state.checkIn)) / 86400000;
    const candidates = raw.filter(room => selectedIds.has(room.hotelId) &&
      room.availableRooms >= state.rooms && room.maxOccupancy >= state.guests);
    for (const room of candidates) {
      if (room.nights !== expectedNights || room.totalPrice !== room.pricePerNight * expectedNights ||
          !Number.isSafeInteger(room.totalPrice * state.rooms)) {
        throw new AppError(502, "HOTEL_INVALID_RESPONSE", "Giá hoặc số đêm từ backend không nhất quán.");
      }
    }
    const matched = candidates.filter(room =>
      (state.maxPricePerNight === undefined || room.pricePerNight <= state.maxPricePerNight) &&
      (state.maxTotalPrice === undefined || room.totalPrice * state.rooms <= state.maxTotalPrice))
      .sort((a, b) => a.totalPrice - b.totalPrice || a.roomTypeId - b.roomTypeId);
    const rooms = matched.slice(0, 3).map(room => {
      const bookingParams = new URLSearchParams({
        roomTypeId: String(room.roomTypeId), checkIn: state.checkIn,
        checkOut: state.checkOut, guestCount: String(state.guests),
      });
      return {
        ...room, currency: "VND",
        totalPricePerRoom: room.totalPrice,
        totalForRequestedRooms: room.totalPrice * state.rooms,
        requestedRooms: state.rooms, guestsPerRoom: state.guests,
        bookingPath: state.rooms === 1 ? "/book?" + bookingParams : null,
        reason: "Còn " + room.availableRooms + " phòng, sức chứa tối đa " + room.maxOccupancy + " khách/phòng; " +
          money(room.pricePerNight) + "/phòng/đêm.",
      };
    });
    const sources = [
      { title: "Danh sách khách sạn đang hoạt động", path: "/api/hotels" },
      { title: "Giá và phòng trống từ backend", path: "/api/availability/search" },
    ];
    const answer = rooms.length ?
      "Tìm thấy " + matched.length + " loại phòng phù hợp cho " + state.checkIn + " → " + state.checkOut +
        ". Hiển thị " + rooms.length + " lựa chọn có tổng giá thấp nhất. Giá và phòng trống cần kiểm tra lại khi đặt." +
        (state.rooms > 1 ? " Luồng đặt phòng hiện tại chỉ hỗ trợ từng phòng; hãy chọn từng phòng hoặc liên hệ nhân viên." : "") :
      "Chưa có phòng trống phù hợp các điều kiện này. Bạn có thể đổi ngày, địa điểm hoặc ngân sách.";
    return response(rooms.length ? "results" : "no_results", answer, { ...state, choices: rooms.map(row => ({ roomTypeId: row.roomTypeId, name: row.roomTypeName, hotelName: row.hotelName })) },
      { rooms, sources, totalMatches: matched.length, retrievedAt: now().toISOString() });
  }
  async function chat(body, accessToken) {
    onlyKeys(body, ["message", "context"]);
    const message = text(body.message, "message", 2000);
    const context = readContext(body.context === undefined ? {} : body.context, { timezone: config.timezone, now: now() });
    const parsed = await extractIntent({ message, context }, now());
    if (parsed.intent === "unsupported") {
      return response("unsupported", "Tôi có thể tìm/so sánh phòng, giải đáp hướng dẫn và đọc dữ liệu vận hành hoặc báo cáo theo quyền tài khoản. Với thao tác đặt/hủy/thanh toán, bạn vui lòng thực hiện trong ứng dụng.", context);
    }
    if (parsed.intent === "faq") {
      const entry = faq(parsed.topic);
      if (!entry) throw new AppError(502, "LLM_INVALID_RESPONSE", "Chưa có nội dung xác thực cho câu hỏi này.");
      return response("faq", entry.answer, context, { sources: entry.sources });
    }
    if (parsed.unsupported.length) {
      return response("clarification", "Dữ liệu hiện tại chưa đủ để kiểm chứng " +
        parsed.unsupported.map(item => LIMITATIONS[item]).join(", ") +
        ". Bạn có muốn tìm theo địa điểm, ngày, số khách mỗi phòng và ngân sách trước không?", parsed.filters,
        { unsupported: parsed.unsupported });
    }
    if (parsed.intent === "compare") return operations.compare({ filters: parsed.filters, ...parsed.comparison });
    if (parsed.intent === "staff") return operations.staff(parsed.staff, accessToken);
    if (parsed.intent === "report") return operations.report(parsed.report, accessToken);
    return search(parsed.filters);
  }
  return { chat, search, ...operations };
}
