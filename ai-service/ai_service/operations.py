from concurrent.futures import ThreadPoolExecutor
from datetime import date as DateValue
from urllib.parse import urlencode

from .contracts import comparison_request, report_request, staff_request
from .errors import AppError
from .validation import filters, iso_timestamp, today_in

STATUS_LABEL = {
    "PENDING_PAYMENT": "Chờ thanh toán", "CONFIRMED": "Đã xác nhận",
    "CHECKED_IN": "Đã nhận phòng", "CHECKED_OUT": "Đã trả phòng",
    "CANCELLED": "Đã hủy", "EXPIRED": "Hết hạn",
}


def money(value):
    return f"{value:,}".replace(",", ".") + "\u00a0₫"


def percentage(value):
    return "Chưa có dữ liệu" if value is None else f"{value:.2f}%"


def _source(title, path):
    return {"title": title, "path": path}


def _result(kind, answer, state, extra=None):
    return {"kind": kind, "answer": answer, "state": state, "rooms": [], "sources": [], **(extra or {})}


def _scope(session, hotel_id):
    if session["role"] == "ROLE_STAFF":
        if not session.get("assignedHotelId"):
            raise AppError(403, "HOTEL_NOT_ASSIGNED", "Tài khoản chưa được phân công khách sạn.")
        if hotel_id and hotel_id != session["assignedHotelId"]:
            raise AppError(403, "HOTEL_SCOPE_DENIED", "Bạn chỉ được xem khách sạn đã được phân công.")
        return session["assignedHotelId"]
    return hotel_id


def _totals(report):
    total = sum(row["totalRoomNights"] for row in report["periods"])
    booked = sum(row["bookedRoomNights"] for row in report["periods"])
    if total > 9_007_199_254_740_991 or booked > 9_007_199_254_740_991:
        raise AppError(502, "HOTEL_INVALID_RESPONSE", "Số liệu báo cáo vượt giới hạn xử lý.")
    return {
        "totalRoomNights": total, "bookedRoomNights": booked,
        "occupancyRate": booked * 100 / total if total else None,
    }


def _staff_insights(groups, date):
    insights = []
    pending_count = len(groups["pending"])
    arrivals_count = len(groups["arrivals"])
    departures_count = len(groups["departures"])
    inhouse_count = len(groups["inhouse"])
    if pending_count > 0:
        insights.append({
            "level": "warning",
            "title": f"{pending_count} đơn chờ thanh toán nhận phòng ngày {date}",
            "detail": "Lễ tân nên liên hệ khách xác nhận hoặc nhắc hoàn tất thanh toán trước khi hết hạn giữ chỗ.",
        })
    if arrivals_count > 0 or departures_count > 0:
        insights.append({
            "level": "info",
            "title": f"Lịch luân chuyển: {arrivals_count} nhận · {departures_count} trả phòng",
            "detail": f"Hiện có {inhouse_count} đơn đang lưu trú. Ưu tiên dọn phòng sớm cho các lượt check-out để kịp đón khách mới.",
        })
    elif pending_count == 0:
        insights.append({
            "level": "positive",
            "title": "Lịch lễ tân thông thoáng",
            "detail": f"Chưa có lượt nhận/trả phòng hoặc đơn chờ thanh toán phát sinh cho ngày {date}.",
        })
    return insights


def _summary_insights(summary, metric):
    insights = []
    if metric == "revenue":
        today_rev = summary["revenueToday"]
        month_rev = summary["revenueThisMonth"]
        if today_rev > 0 and month_rev > 0:
            share = today_rev * 100 / month_rev
            insights.append({
                "level": "positive",
                "title": f"Hôm nay đóng góp {share:.1f}% doanh thu tháng",
                "detail": f"Doanh thu hôm nay đạt {money(today_rev)} trên tổng {money(month_rev)} tháng hiện tại.",
            })
        elif today_rev == 0:
            insights.append({
                "level": "info",
                "title": "Chưa phát sinh doanh thu mới hôm nay",
                "detail": f"Tổng doanh thu tháng hiện tại đang ở mức {money(month_rev)}.",
            })
    else:
        hotels = summary["totalHotels"]
        rooms = summary["totalRooms"]
        avg = (rooms / hotels) if hotels else 0
        insights.append({
            "level": "positive" if summary["totalBookingsToday"] > 0 else "info",
            "title": f"{summary['totalBookingsToday']} đơn mới hôm nay · {rooms} phòng / {hotels} khách sạn",
            "detail": f"Trung bình {avg:.1f} phòng mỗi khách sạn; tổng cộng {summary['totalBookingsAll']} đơn và {summary['totalUsers']} tài khoản trong hệ thống.",
        })
    return insights


def _occupancy_insights(primary, delta):
    insights = []
    rate = primary["occupancyRate"]
    if rate is not None:
        if rate < 40:
            insights.append({
                "level": "warning",
                "title": f"Công suất thấp ({rate:.1f}%)",
                "detail": "Tỷ lệ lấp đầy dưới 40% — còn nhiều phòng trống, nên cân nhắc chạy ưu đãi hoặc gói combo cuối tuần.",
            })
        elif rate >= 85:
            insights.append({
                "level": "positive",
                "title": f"Công suất cao ({rate:.1f}%)",
                "detail": "Khách sạn gần kín phòng — cần theo dõi sát đơn chờ thanh toán để tránh giữ chỗ ảo.",
            })
        else:
            insights.append({
                "level": "info",
                "title": f"Công suất ở mức ổn định ({rate:.1f}%)",
                "detail": f"Đã khai thác {primary['bookedRoomNights']}/{primary['totalRoomNights']} đêm phòng trong kỳ.",
            })
    if delta is not None:
        if delta >= 5:
            insights.append({
                "level": "positive",
                "title": f"Tăng trưởng +{delta:.2f} điểm %",
                "detail": "Công suất kỳ chính tăng rõ rệt so với kỳ so sánh.",
            })
        elif delta <= -5:
            insights.append({
                "level": "warning",
                "title": f"Sụt giảm {abs(delta):.2f} điểm %",
                "detail": "Công suất giảm đáng kể so với kỳ so sánh — nên rà soát lại giá bán và chiến dịch thu hút khách.",
            })
    return insights


class Operations:
    def __init__(self, config, hotel_client, now):
        self.config, self.hotel_client, self.now = config, hotel_client, now

    def _require_role(self, token, roles):
        session = self.hotel_client.session(token)
        if session["role"] not in roles:
            raise AppError(403, "FORBIDDEN", "Tài khoản không có quyền sử dụng chức năng này.")
        return session

    def compare(self, body, advice=None):
        client = self.hotel_client
        config, now = self.config, self.now()
        input_value = comparison_request({
            "roomTypeIds": body.get("roomTypeIds"), "preference": body.get("preference"),
        })
        filter_input = body.get("filters")
        state = {"rooms": 1, **filters({} if filter_input is None else filter_input, config.timezone, now),
                 "comparison": input_value}
        missing = [key for key in ("checkIn", "checkOut", "guests") if key not in state]
        if len(input_value["roomTypeIds"]) < 2 or missing:
            return _result(
                "clarification",
                (advice + " " if advice else "") +
                "Để so sánh giá & phòng trống chính xác, hãy chọn 2–3 loại phòng và cung cấp ngày nhận, ngày trả cùng số khách mỗi phòng.",
                state, {"missing": (["roomTypeIds"] if len(input_value["roomTypeIds"]) < 2 else []) + missing},
            )
        with ThreadPoolExecutor(max_workers=3) as executor:
            hotel_future = executor.submit(client.hotels)
            type_future = executor.submit(client.room_types)
            availability_future = executor.submit(client.availability, {
                key: state[key] for key in ("checkIn", "checkOut", "guests", "rooms")
            })
            hotels, types, available = hotel_future.result(), type_future.result(), availability_future.result()
        hotel_map = {row["id"]: row for row in hotels if row["active"]}
        active = set(hotel_map.keys())
        selected = [
            next((row for row in types if row["id"] == room_id and row["hotelId"] in active), None)
            for room_id in input_value["roomTypeIds"]
        ]
        if any(row is None for row in selected):
            return _result("no_results", "Có loại phòng không tồn tại hoặc khách sạn đã ngừng hoạt động. Hãy tìm và chọn lại phòng.", state)
        nights = (DateValue.fromisoformat(state["checkOut"]) - DateValue.fromisoformat(state["checkIn"])).days
        snapshots = {}
        for room_type in selected:
            row = next((item for item in available if item["roomTypeId"] == room_type["id"] and
                        item["hotelId"] == room_type["hotelId"] and item["maxOccupancy"] >= state["guests"] and
                        item["availableRooms"] >= state["rooms"]), None)
            if not row:
                continue
            if (row["nights"] != nights or row["totalPrice"] != row["pricePerNight"] * nights or
                    row["totalPrice"] * state["rooms"] > 9_007_199_254_740_991):
                raise AppError(502, "HOTEL_INVALID_RESPONSE", "Giá so sánh từ backend không nhất quán.")
            total = row["totalPrice"] * state["rooms"]
            within = ((state.get("maxPricePerNight") is None or row["pricePerNight"] <= state["maxPricePerNight"]) and
                      (state.get("maxTotalPrice") is None or total <= state["maxTotalPrice"]))
            query = urlencode({
                "roomTypeId": row["roomTypeId"], "checkIn": state["checkIn"],
                "checkOut": state["checkOut"], "guestCount": state["guests"],
            })
            snapshots[room_type["id"]] = {
                **row, "currency": "VND", "totalPricePerRoom": row["totalPrice"],
                "totalForRequestedRooms": total, "requestedRooms": state["rooms"],
                "guestsPerRoom": state["guests"], "withinBudget": within,
                "bookingPath": "/book?" + query if state["rooms"] == 1 else None,
                "reason": "Còn phòng và phù hợp ngân sách đã nhập." if within
                          else "Còn phòng, nhưng vượt ngân sách đã nhập.",
            }
        rooms = [snapshots[row["id"]] for row in selected if row["id"] in snapshots]
        ranked = [row for row in rooms if row["withinBudget"]]
        if input_value["preference"] == "capacity":
            ranked.sort(key=lambda row: (-row["maxOccupancy"], row["totalForRequestedRooms"], row["roomTypeId"]))
        else:
            ranked.sort(key=lambda row: (row["totalForRequestedRooms"], row["roomTypeId"]))
        recommended = ranked[0] if ranked else None
        unavailable = [row["id"] for row in selected if row["id"] not in snapshots]
        columns = ["Tiêu chí", *[row["name"] + " · " + row["hotelName"] for row in selected]]
        values = lambda function: [function(item, snapshots.get(item["id"])) for item in selected]

        def _rating_label(item, _row):
            h = hotel_map.get(item["hotelId"], {})
            if h.get("averageRating") is not None and h.get("reviewCount"):
                return f"★ {h['averageRating']:.1f} ({h['reviewCount']} đánh giá)"
            return "Chưa có đánh giá"

        table = {"columns": columns, "rows": [
            ["Vị trí", *values(lambda item, _row: hotel_map.get(item["hotelId"], {}).get("address", "—"))],
            ["Đánh giá", *values(_rating_label)],
            ["Giá/phòng/đêm", *values(lambda _type, row: money(row["pricePerNight"]) if row else "Chưa có báo giá phù hợp")],
            [f"Tổng {state['rooms']} phòng / {nights} đêm", *values(lambda _type, row: money(row["totalForRequestedRooms"]) if row else "—")],
            ["Khách tiêu chuẩn / tối đa", *values(lambda item, _row: f"{item['standardOccupancy']} / {item['maxOccupancy']}")],
            ["Phòng trống", *values(lambda _type, row: str(row["availableRooms"]) if row else "Không đủ phòng hoặc sức chứa")],
            ["Ngân sách", *values(lambda _type, row: "—" if not row else "Phù hợp" if row["withinBudget"] else "Vượt ngân sách")],
            ["Chính sách hủy", *values(lambda _item, _row: "Miễn phí hủy trước 24h (trễ phí 20%)")],
            ["Mô tả & tiện ích", *values(lambda item, _row: (item["description"][:1000] or "Chưa có mô tả"))],
        ]}
        summary_line = (
            f"So sánh cùng kỳ {state['checkIn']} → {state['checkOut']} cho {state['guests']} khách/phòng. " +
            (f"Gợi ý {recommended['roomTypeName']} tại {recommended['hotelName']}" +
             (" theo sức chứa tối đa, sau đó giá thấp nhất." if input_value["preference"] == "capacity"
              else " theo tổng giá thấp nhất trong ngân sách.") if recommended else
             "Chưa có lựa chọn còn phòng phù hợp ngân sách để đề xuất.") +
            (" Một số lựa chọn hiện không đủ phòng hoặc sức chứa." if unavailable else "")
        )
        answer = f"{advice}\n\n{summary_line}" if advice else summary_line
        return _result("comparison", answer, {
            **state, "choices": [{"roomTypeId": row["id"], "name": row["name"], "hotelName": row["hotelName"]}
                                 for row in selected],
        }, {
            "rooms": rooms, "table": table,
            "comparison": {"preference": input_value["preference"],
                           "recommendedRoomTypeId": recommended["roomTypeId"] if recommended else None,
                           "unavailableRoomTypeIds": unavailable},
            "sources": [_source("Thông tin loại phòng", "/api/room-types"),
                        _source("Giá và phòng trống", "/api/availability/search")],
            "retrievedAt": iso_timestamp(self.now()),
        })

    def staff(self, body, token):
        input_value = staff_request(body)
        session = self._require_role(token, ("ROLE_STAFF", "ROLE_ADMIN"))
        hotel_id = _scope(session, input_value.get("hotelId"))
        if not hotel_id:
            return _result("clarification", "Hãy chọn khách sạn để xem công việc lễ tân.",
                           {"staff": input_value}, {"missing": ["hotelId"]})
        date = input_value.get("date") or today_in(self.config.timezone, self.now())
        if input_value["task"] == "inhouse" and date != today_in(self.config.timezone, self.now()):
            return _result(
                "clarification",
                "Danh sách đang lưu trú chỉ phản ánh trạng thái hiện tại. Hãy chọn hôm nay; backend chưa có lịch sử check-in/out để tái dựng ngày khác.",
                {"staff": input_value},
            )
        bookings = self.hotel_client.bookings(hotel_id, token)
        groups = {
            "arrivals": [row for row in bookings if row["checkIn"] == date and row["status"] == "CONFIRMED"],
            "departures": [row for row in bookings if row["checkOut"] == date and row["status"] == "CHECKED_IN"],
            "inhouse": [row for row in bookings if row["status"] == "CHECKED_IN"],
            "pending": [row for row in bookings if row["checkIn"] == date and row["status"] == "PENDING_PAYMENT"],
        }
        labels = {"arrivals": "Chờ nhận phòng", "departures": "Cần trả phòng", "inhouse": "Đang lưu trú",
                  "pending": "Chờ thanh toán, nhận phòng ngày đã chọn"}
        state = {"staff": {**input_value, "hotelId": hotel_id, "date": date}}
        metrics = [{"label": label, "value": str(len(groups[task]))} for task, label in labels.items()]
        if input_value["task"] == "summary":
            answer = (f"Khách sạn #{hotel_id}, ngày {date}: {len(groups['arrivals'])} đơn chờ nhận phòng, "
                      f"{len(groups['departures'])} đơn cần trả phòng, {len(groups['pending'])} đơn chờ thanh toán có ngày nhận phòng này. "
                      f"{len(groups['inhouse'])} đơn đang ở theo trạng thái hiện tại. Đây là số đơn, không phải số khách.")
            table = {"columns": ["Công việc", "Số đơn"], "rows": [[item["label"], item["value"]] for item in metrics]}
        else:
            rows = groups[input_value["task"]]
            answer = (f"{labels[input_value['task']]}: {len(rows)} đơn tại khách sạn #{hotel_id}" +
                      (" theo trạng thái hiện tại." if input_value["task"] == "inhouse" else f", ngày {date}.") +
                      (" Hiển thị 50 đơn đầu." if len(rows) > 50 else ""))
            rows = sorted(rows, key=lambda row: (row["checkIn"], row["id"]))[:50]
            table = {
                "columns": ["Mã đơn", "Loại phòng", "Nhận phòng", "Trả phòng", "Số khách", "Trạng thái"],
                "rows": [[row["code"], row["roomTypeName"], row["checkIn"], row["checkOut"],
                          str(row["guestCount"]), STATUS_LABEL[row["status"]]] for row in rows],
            }
        return _result("staff", answer, state, {
            "table": table, "metrics": metrics,
            "insights": _staff_insights(groups, date),
            "totalRows": None if input_value["task"] == "summary" else len(groups[input_value["task"]]),
            "sources": [_source("Danh sách đơn theo quyền khách sạn", "/api/admin/bookings")],
            "retrievedAt": iso_timestamp(self.now()),
        })

    def report(self, body, token):
        input_value = report_request(body)
        self._require_role(token, ("ROLE_ADMIN",))
        state = {"report": input_value}
        if input_value["metric"] != "occupancy":
            if any(input_value.get(key) for key in ("hotelId", "from", "to", "compareFrom", "compareTo")):
                return _result(
                    "clarification",
                    "Backend hiện chỉ có doanh thu/tổng quan toàn hệ thống cho hôm nay hoặc tháng hiện tại. Chưa hỗ trợ lọc khách sạn hay so sánh doanh thu theo khoảng tùy chọn.",
                    state,
                )
            summary = self.hotel_client.summary(token)
            metrics = (
                [{"label": "Doanh thu hôm nay", "value": money(summary["revenueToday"])},
                 {"label": "Doanh thu tháng hiện tại", "value": money(summary["revenueThisMonth"])}]
                if input_value["metric"] == "revenue" else [
                    {"label": "Đơn tạo hôm nay", "value": str(summary["totalBookingsToday"])},
                    {"label": "Tổng đơn", "value": str(summary["totalBookingsAll"])},
                    {"label": "Khách sạn", "value": str(summary["totalHotels"])},
                    {"label": "Phòng", "value": str(summary["totalRooms"])},
                    {"label": "Tài khoản", "value": str(summary["totalUsers"])},
                ]
            )
            answer = (
                "Doanh thu toàn hệ thống " +
                ("hôm nay: " + money(summary["revenueToday"]) if input_value["period"] == "today"
                 else "tháng hiện tại: " + money(summary["revenueThisMonth"])) +
                ". Backend cộng giá trị đơn CONFIRMED/CHECKED_IN/CHECKED_OUT theo ngày tạo đơn, múi giờ Asia/Ho_Chi_Minh; đây không phải số đối soát tiền đã thanh toán."
                if input_value["metric"] == "revenue" else
                f"Tổng quan toàn hệ thống: {summary['totalBookingsToday']} đơn tạo hôm nay, {summary['totalHotels']} khách sạn và {summary['totalRooms']} phòng."
            )
            return _result("report", answer, state, {
                "metrics": metrics, "table": {"columns": ["Chỉ số", "Giá trị"],
                                               "rows": [[item["label"], item["value"]] for item in metrics]},
                "insights": _summary_insights(summary, input_value["metric"]),
                "sources": [_source("Tổng hợp quản trị", "/api/admin/dashboard/summary")],
                "retrievedAt": iso_timestamp(self.now()),
            })
        missing = [key for key in ("hotelId", "from", "to") if key not in input_value]
        if bool(input_value.get("compareFrom")) != bool(input_value.get("compareTo")):
            missing.append("compareTo" if input_value.get("compareFrom") else "compareFrom")
        if missing:
            return _result("clarification", "Hãy chọn khách sạn và nhập đầy đủ ngày đầu/cuối của mỗi kỳ báo cáo.",
                           state, {"missing": missing})
        first = self.hotel_client.occupancy(
            {key: input_value[key] for key in ("hotelId", "from", "to", "groupBy")}, token
        )
        primary = _totals(first)
        metrics = [
            {"label": "Công suất kỳ chính", "value": percentage(primary["occupancyRate"])},
            {"label": "Đêm phòng đã đặt", "value": str(primary["bookedRoomNights"])},
            {"label": "Tổng đêm phòng có dữ liệu", "value": str(primary["totalRoomNights"])},
        ]
        answer = (f"{first['hotelName']}, {input_value['from']} → {input_value['to']} (bao gồm ngày cuối): " +
                  ("chưa có dữ liệu công suất." if primary["occupancyRate"] is None
                   else "công suất " + percentage(primary["occupancyRate"]) + "."))
        table = {"columns": ["Kỳ", "Đêm phòng đã đặt", "Tổng đêm phòng", "Công suất"],
                 "rows": [[row["periodLabel"], str(row["bookedRoomNights"]), str(row["totalRoomNights"]),
                           percentage(row["bookedRoomNights"] * 100 / row["totalRoomNights"])
                           if row["totalRoomNights"] else "Chưa có dữ liệu"] for row in first["periods"]]}
        comparison = None
        if input_value.get("compareFrom") and input_value.get("compareTo"):
            second = self.hotel_client.occupancy({
                "hotelId": input_value["hotelId"], "from": input_value["compareFrom"],
                "to": input_value["compareTo"], "groupBy": input_value["groupBy"],
            }, token)
            secondary = _totals(second)
            delta = (primary["occupancyRate"] - secondary["occupancyRate"]
                     if primary["occupancyRate"] is not None and secondary["occupancyRate"] is not None else None)
            comparison = {"primary": primary, "secondary": secondary, "differencePercentagePoints": delta}
            metrics.extend([
                {"label": "Công suất kỳ so sánh", "value": percentage(secondary["occupancyRate"])},
                {"label": "Chênh lệch", "value": "Chưa đủ dữ liệu" if delta is None
                 else ("+" if delta >= 0 else "") + f"{delta:.2f} điểm %"},
            ])
            answer += (" Kỳ so sánh " + input_value["compareFrom"] + " → " + input_value["compareTo"] + ": " +
                       percentage(secondary["occupancyRate"]) +
                       (". Chưa đủ dữ liệu để kết luận chênh lệch." if delta is None else
                        "; kỳ chính " + ("cao hơn " if delta >= 0 else "thấp hơn ") +
                        f"{abs(delta):.2f} điểm phần trăm."))
            table = {"columns": ["Khoảng thời gian", "Đêm phòng đã đặt", "Tổng đêm phòng", "Công suất"],
                     "rows": [
                         [input_value["from"] + " → " + input_value["to"], str(primary["bookedRoomNights"]),
                          str(primary["totalRoomNights"]), percentage(primary["occupancyRate"])],
                         [input_value["compareFrom"] + " → " + input_value["compareTo"],
                          str(secondary["bookedRoomNights"]), str(secondary["totalRoomNights"]),
                          percentage(secondary["occupancyRate"])],
                     ]}
        answer += " Tỷ lệ được tính theo tổng đêm phòng có dữ liệu, không lấy trung bình các tỷ lệ và không suy đoán nguyên nhân tăng/giảm."
        delta_val = comparison["differencePercentagePoints"] if comparison else None
        return _result("report", answer, state, {
            "metrics": metrics, "table": table, "comparison": comparison,
            "insights": _occupancy_insights(primary, delta_val),
            "sources": [_source("Báo cáo công suất", "/api/reports/occupancy")],
            "retrievedAt": iso_timestamp(self.now()),
        })
def create_operations(config, hotel_client, now):
    return Operations(config, hotel_client, now)
