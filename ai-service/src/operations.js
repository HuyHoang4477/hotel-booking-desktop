import { AppError } from "./errors.js";
import { filters, todayIn } from "./validation.js";
import { comparisonRequest, staffRequest, reportRequest } from "./contracts.js";

const money = value => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
const statusLabel = { PENDING_PAYMENT: "Chờ thanh toán", CONFIRMED: "Đã xác nhận", CHECKED_IN: "Đã nhận phòng", CHECKED_OUT: "Đã trả phòng", CANCELLED: "Đã hủy", EXPIRED: "Hết hạn" };
const percentage = value => value === null ? "Chưa có dữ liệu" : value.toFixed(2) + "%";
const source = (title, path) => ({ title, path });
function result(kind, answer, state, extra = {}) {
  return { kind, answer, state, rooms: [], sources: [], ...extra };
}
function scope(session, hotelId) {
  if (session.role === "ROLE_STAFF") {
    if (!session.assignedHotelId) throw new AppError(403, "HOTEL_NOT_ASSIGNED", "Tài khoản chưa được phân công khách sạn.");
    if (hotelId && hotelId !== session.assignedHotelId) throw new AppError(403, "HOTEL_SCOPE_DENIED", "Bạn chỉ được xem khách sạn đã được phân công.");
    return session.assignedHotelId;
  }
  return hotelId;
}
function totals(report) {
  const total = report.periods.reduce((sum, row) => sum + row.totalRoomNights, 0);
  const booked = report.periods.reduce((sum, row) => sum + row.bookedRoomNights, 0);
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(booked)) throw new AppError(502, "HOTEL_INVALID_RESPONSE", "Số liệu báo cáo vượt giới hạn xử lý.");
  return { totalRoomNights: total, bookedRoomNights: booked, occupancyRate: total ? booked * 100 / total : null };
}
export function createOperations({ config, hotelClient, now }) {
  async function requireRole(token, roles) {
    // Backend verifies JWT signature, expiry and current account state on every privileged operation.
    const session = await hotelClient.session(token);
    if (!roles.includes(session.role)) throw new AppError(403, "FORBIDDEN", "Tài khoản không có quyền sử dụng chức năng này.");
    return session;
  }
  async function compare(body) {
    const input = comparisonRequest({ roomTypeIds: body.roomTypeIds, preference: body.preference });
    const state = { rooms: 1, ...filters(body.filters ?? {}, { timezone: config.timezone, now: now() }), comparison: input };
    const missing = ["checkIn", "checkOut", "guests"].filter(key => state[key] === undefined);
    if (input.roomTypeIds.length < 2 || missing.length) {
      return result("clarification", "Để so sánh, hãy chọn 2–3 loại phòng và cung cấp ngày nhận, ngày trả cùng số khách mỗi phòng.", state,
        { missing: [...(input.roomTypeIds.length < 2 ? ["roomTypeIds"] : []), ...missing] });
    }
    const [hotels, types, available] = await Promise.all([
      hotelClient.hotels(), hotelClient.roomTypes(),
      hotelClient.availability({ checkIn: state.checkIn, checkOut: state.checkOut, guests: state.guests, rooms: state.rooms }),
    ]);
    const active = new Set(hotels.filter(row => row.active).map(row => row.id));
    const selected = input.roomTypeIds.map(id => types.find(row => row.id === id && active.has(row.hotelId)));
    if (selected.some(row => !row)) {
      return result("no_results", "Có loại phòng không tồn tại hoặc khách sạn đã ngừng hoạt động. Hãy tìm và chọn lại phòng.", state);
    }
    const nights = (Date.parse(state.checkOut) - Date.parse(state.checkIn)) / 86400000;
    const snapshots = new Map();
    for (const type of selected) {
      const row = available.find(item => item.roomTypeId === type.id && item.hotelId === type.hotelId &&
        item.maxOccupancy >= state.guests && item.availableRooms >= state.rooms);
      if (!row) continue;
      if (row.nights !== nights || row.totalPrice !== row.pricePerNight * nights ||
          !Number.isSafeInteger(row.totalPrice * state.rooms)) {
        throw new AppError(502, "HOTEL_INVALID_RESPONSE", "Giá so sánh từ backend không nhất quán.");
      }
      const total = row.totalPrice * state.rooms;
      const withinBudget = (state.maxPricePerNight === undefined || row.pricePerNight <= state.maxPricePerNight) &&
        (state.maxTotalPrice === undefined || total <= state.maxTotalPrice);
      const params = new URLSearchParams({ roomTypeId: String(row.roomTypeId), checkIn: state.checkIn, checkOut: state.checkOut, guestCount: String(state.guests) });
      snapshots.set(type.id, { ...row, currency: "VND", totalPricePerRoom: row.totalPrice, totalForRequestedRooms: total,
        requestedRooms: state.rooms, guestsPerRoom: state.guests, withinBudget,
        bookingPath: state.rooms === 1 ? "/book?" + params : null,
        reason: withinBudget ? "Còn phòng và phù hợp ngân sách đã nhập." : "Còn phòng, nhưng vượt ngân sách đã nhập." });
    }
    const rooms = selected.flatMap(type => snapshots.has(type.id) ? [snapshots.get(type.id)] : []);
    const ranked = rooms.filter(row => row.withinBudget).sort((a, b) =>
      (input.preference === "capacity" ? b.maxOccupancy - a.maxOccupancy : 0) ||
      a.totalForRequestedRooms - b.totalForRequestedRooms || a.roomTypeId - b.roomTypeId);
    const recommended = ranked[0];
    const unavailable = selected.filter(type => !snapshots.has(type.id)).map(type => type.id);
    const columns = ["Tiêu chí", ...selected.map(type => type.name + " · " + type.hotelName)];
    const values = fn => selected.map(type => fn(type, snapshots.get(type.id)));
    const table = { columns, rows: [
      ["Giá/phòng/đêm", ...values((_type, row) => row ? money(row.pricePerNight) : "Chưa có báo giá phù hợp")],
      ["Tổng " + state.rooms + " phòng / " + nights + " đêm", ...values((_type, row) => row ? money(row.totalForRequestedRooms) : "—")],
      ["Khách tiêu chuẩn / tối đa", ...values(type => type.standardOccupancy + " / " + type.maxOccupancy)],
      ["Phòng trống", ...values((_type, row) => row ? String(row.availableRooms) : "Không đủ phòng hoặc sức chứa")],
      ["Ngân sách", ...values((_type, row) => !row ? "—" : row.withinBudget ? "Phù hợp" : "Vượt ngân sách")],
      ["Mô tả", ...values(type => type.description.slice(0, 1000) || "Chưa có mô tả")],
    ] };
    const answer = "So sánh cùng kỳ " + state.checkIn + " → " + state.checkOut + " cho " + state.guests + " khách/phòng. " +
      (recommended ? "Gợi ý " + recommended.roomTypeName + " tại " + recommended.hotelName +
        (input.preference === "capacity" ? " theo sức chứa tối đa, sau đó giá thấp nhất." : " theo tổng giá thấp nhất trong ngân sách.") :
        "Chưa có lựa chọn còn phòng phù hợp ngân sách để đề xuất.") +
      (unavailable.length ? " Một số lựa chọn hiện không đủ phòng hoặc sức chứa." : "") +
      " Chưa kiểm chứng tiện nghi ngoài dữ liệu mô tả; kiểm tra lại giá khi đặt.";
    return result("comparison", answer, { ...state, choices: selected.map(type => ({ roomTypeId: type.id, name: type.name, hotelName: type.hotelName })) },
      { rooms, table, comparison: { preference: input.preference, recommendedRoomTypeId: recommended?.roomTypeId ?? null, unavailableRoomTypeIds: unavailable },
        sources: [source("Thông tin loại phòng", "/api/room-types"), source("Giá và phòng trống", "/api/availability/search")],
        retrievedAt: now().toISOString() });
  }
  async function staff(body, token) {
    const input = staffRequest(body);
    const session = await requireRole(token, ["ROLE_STAFF", "ROLE_ADMIN"]);
    const hotelId = scope(session, input.hotelId);
    if (!hotelId) return result("clarification", "Hãy chọn khách sạn để xem công việc lễ tân.", { staff: input }, { missing: ["hotelId"] });
    const date = input.date ?? todayIn(config.timezone, now());
    if (input.task === "inhouse" && date !== todayIn(config.timezone, now())) {
      return result("clarification", "Danh sách đang lưu trú chỉ phản ánh trạng thái hiện tại. Hãy chọn hôm nay; backend chưa có lịch sử check-in/out để tái dựng ngày khác.", { staff: input });
    }
    const bookings = await hotelClient.bookings(hotelId, token);
    const groups = {
      arrivals: bookings.filter(row => row.checkIn === date && row.status === "CONFIRMED"),
      departures: bookings.filter(row => row.checkOut === date && row.status === "CHECKED_IN"),
      inhouse: bookings.filter(row => row.status === "CHECKED_IN"),
      pending: bookings.filter(row => row.checkIn === date && row.status === "PENDING_PAYMENT"),
    };
    const labels = { arrivals: "Chờ nhận phòng", departures: "Cần trả phòng", inhouse: "Đang lưu trú", pending: "Chờ thanh toán, nhận phòng ngày đã chọn" };
    const state = { staff: { ...input, hotelId, date } };
    const metrics = Object.entries(labels).map(([task, label]) => ({ label, value: String(groups[task].length) }));
    let table;
    let answer;
    if (input.task === "summary") {
      answer = "Khách sạn #" + hotelId + ", ngày " + date + ": " + groups.arrivals.length + " đơn chờ nhận phòng, " +
        groups.departures.length + " đơn cần trả phòng, " + groups.pending.length + " đơn chờ thanh toán có ngày nhận phòng này. " +
        groups.inhouse.length + " đơn đang ở theo trạng thái hiện tại. Đây là số đơn, không phải số khách.";
      table = { columns: ["Công việc", "Số đơn"], rows: metrics.map(row => [row.label, row.value]) };
    } else {
      const rows = groups[input.task];
      answer = labels[input.task] + ": " + rows.length + " đơn tại khách sạn #" + hotelId +
        (input.task === "inhouse" ? " theo trạng thái hiện tại." : ", ngày " + date + ".") +
        (rows.length > 50 ? " Hiển thị 50 đơn đầu." : "");
      table = { columns: ["Mã đơn", "Loại phòng", "Nhận phòng", "Trả phòng", "Số khách", "Trạng thái"],
        rows: rows.slice().sort((a, b) => a.checkIn.localeCompare(b.checkIn) || a.id - b.id).slice(0, 50)
          .map(row => [row.code, row.roomTypeName, row.checkIn, row.checkOut, String(row.guestCount), statusLabel[row.status]]) };
    }
    return result("staff", answer, state, { table, metrics, totalRows: input.task === "summary" ? null : groups[input.task].length,
      sources: [source("Danh sách đơn theo quyền khách sạn", "/api/admin/bookings")],
      retrievedAt: now().toISOString() });
  }
  async function report(body, token) {
    const input = reportRequest(body);
    await requireRole(token, ["ROLE_ADMIN"]);
    const state = { report: input };
    if (input.metric !== "occupancy") {
      if (input.hotelId || input.from || input.to || input.compareFrom || input.compareTo) {
        return result("clarification", "Backend hiện chỉ có doanh thu/tổng quan toàn hệ thống cho hôm nay hoặc tháng hiện tại. Chưa hỗ trợ lọc khách sạn hay so sánh doanh thu theo khoảng tùy chọn.", state);
      }
      const summary = await hotelClient.summary(token);
      const metrics = input.metric === "revenue" ?
        [{ label: "Doanh thu hôm nay", value: money(summary.revenueToday) }, { label: "Doanh thu tháng hiện tại", value: money(summary.revenueThisMonth) }] :
        [{ label: "Đơn tạo hôm nay", value: String(summary.totalBookingsToday) },
          { label: "Tổng đơn", value: String(summary.totalBookingsAll) },
          { label: "Khách sạn", value: String(summary.totalHotels) },
          { label: "Phòng", value: String(summary.totalRooms) },
          { label: "Tài khoản", value: String(summary.totalUsers) }];
      const answer = input.metric === "revenue" ?
        "Doanh thu toàn hệ thống " + (input.period === "today" ? "hôm nay: " + money(summary.revenueToday) : "tháng hiện tại: " + money(summary.revenueThisMonth)) +
          ". Backend cộng giá trị đơn CONFIRMED/CHECKED_IN/CHECKED_OUT theo ngày tạo đơn, múi giờ Asia/Ho_Chi_Minh; đây không phải số đối soát tiền đã thanh toán." :
        "Tổng quan toàn hệ thống: " + summary.totalBookingsToday + " đơn tạo hôm nay, " + summary.totalHotels + " khách sạn và " + summary.totalRooms + " phòng.";
      return result("report", answer, state, { metrics, table: { columns: ["Chỉ số", "Giá trị"], rows: metrics.map(row => [row.label, row.value]) },
        sources: [source("Tổng hợp quản trị", "/api/admin/dashboard/summary")], retrievedAt: now().toISOString() });
    }
    const missing = ["hotelId", "from", "to"].filter(key => input[key] === undefined);
    if (Boolean(input.compareFrom) !== Boolean(input.compareTo)) missing.push(input.compareFrom ? "compareTo" : "compareFrom");
    if (missing.length) return result("clarification", "Hãy chọn khách sạn và nhập đầy đủ ngày đầu/cuối của mỗi kỳ báo cáo.", state, { missing });
    const first = await hotelClient.occupancy({ hotelId: input.hotelId, from: input.from, to: input.to, groupBy: input.groupBy }, token);
    const primary = totals(first);
    const metrics = [
      { label: "Công suất kỳ chính", value: percentage(primary.occupancyRate) },
      { label: "Đêm phòng đã đặt", value: String(primary.bookedRoomNights) },
      { label: "Tổng đêm phòng có dữ liệu", value: String(primary.totalRoomNights) },
    ];
    let answer = first.hotelName + ", " + input.from + " → " + input.to + " (bao gồm ngày cuối): " +
      (primary.occupancyRate === null ? "chưa có dữ liệu công suất." : "công suất " + percentage(primary.occupancyRate) + ".");
    let table = { columns: ["Kỳ", "Đêm phòng đã đặt", "Tổng đêm phòng", "Công suất"],
      rows: first.periods.map(row => [row.periodLabel, String(row.bookedRoomNights), String(row.totalRoomNights),
        row.totalRoomNights ? percentage(row.bookedRoomNights * 100 / row.totalRoomNights) : "Chưa có dữ liệu"]) };
    let comparison = null;
    if (input.compareFrom && input.compareTo) {
      const second = await hotelClient.occupancy({ hotelId: input.hotelId, from: input.compareFrom, to: input.compareTo, groupBy: input.groupBy }, token);
      const secondary = totals(second);
      const delta = primary.occupancyRate === null || secondary.occupancyRate === null ? null : primary.occupancyRate - secondary.occupancyRate;
      comparison = { primary, secondary, differencePercentagePoints: delta };
      metrics.push({ label: "Công suất kỳ so sánh", value: percentage(secondary.occupancyRate) },
        { label: "Chênh lệch", value: delta === null ? "Chưa đủ dữ liệu" : (delta >= 0 ? "+" : "") + delta.toFixed(2) + " điểm %" });
      answer += " Kỳ so sánh " + input.compareFrom + " → " + input.compareTo + ": " + percentage(secondary.occupancyRate) +
        (delta === null ? ". Chưa đủ dữ liệu để kết luận chênh lệch." : "; kỳ chính " + (delta >= 0 ? "cao hơn " : "thấp hơn ") + Math.abs(delta).toFixed(2) + " điểm phần trăm.");
      table = { columns: ["Khoảng thời gian", "Đêm phòng đã đặt", "Tổng đêm phòng", "Công suất"], rows: [
        [input.from + " → " + input.to, String(primary.bookedRoomNights), String(primary.totalRoomNights), percentage(primary.occupancyRate)],
        [input.compareFrom + " → " + input.compareTo, String(secondary.bookedRoomNights), String(secondary.totalRoomNights), percentage(secondary.occupancyRate)],
      ] };
    }
    answer += " Tỷ lệ được tính theo tổng đêm phòng có dữ liệu, không lấy trung bình các tỷ lệ và không suy đoán nguyên nhân tăng/giảm.";
    return result("report", answer, state, { metrics, table, comparison,
      sources: [source("Báo cáo công suất", "/api/reports/occupancy")], retrievedAt: now().toISOString() });
  }
  return { compare, staff, report };
}
