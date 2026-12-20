from datetime import date as Date, timedelta
from urllib.parse import urlencode

from .contracts import read_context
from .errors import AppError, bad_request
from .knowledge import faq
from .operations import create_operations, money
from .validation import filters, iso_timestamp, normalize, only_keys, text

LABELS = {
    "location": "địa điểm hoặc khách sạn", "checkIn": "ngày nhận phòng",
    "checkOut": "ngày trả phòng", "guests": "số khách mỗi phòng",
}
LIMITATIONS = {
    "amenities": "tiện nghi", "proximity": "khoảng cách đến biển/địa danh",
    "accessibility": "điều kiện tiếp cận", "other": "yêu cầu bổ sung",
}


def _response(kind, answer, state, extra=None):
    return {"kind": kind, "answer": answer, "state": state, "rooms": [], "sources": [], **(extra or {})}


class Assistant:
    def __init__(self, config, hotel_client, extract_intent, now):
        self.config, self.hotel_client, self.extract_intent, self.now = config, hotel_client, extract_intent, now
        self.operations = create_operations(config, hotel_client, now)

    def search(self, input_value):
        state = {"rooms": 1, **filters(input_value, self.config.timezone, self.now())}
        missing = [key for key in ("checkIn", "checkOut", "guests") if key not in state]
        if not state.get("hotelId") and not state.get("location"):
            missing.insert(0, "location")
        if missing:
            return _response("clarification", "Bạn cho biết thêm " +
                             ", ".join(LABELS[key] for key in missing) + " nhé.", state, {"missing": missing})
        hotels = self.hotel_client.hotels()
        words = normalize(state["location"]).split() if state.get("location") else []
        if state.get("location") and not words:
            raise bad_request("Địa điểm cần có chữ hoặc số.")
        selected = [
            hotel for hotel in hotels if hotel["active"] and
            (not state.get("hotelId") or hotel["id"] == state["hotelId"]) and
            (not words or all(word in normalize(hotel["name"] + " " + hotel["address"]).split() for word in words))
        ]
        if not selected:
            return _response(
                "no_results",
                "Chưa tìm thấy khách sạn đang hoạt động khớp địa điểm. Bạn thử tên khách sạn hoặc địa điểm khác nhé.",
                state,
            )
        raw = self.hotel_client.availability(state)
        selected_ids = {hotel["id"] for hotel in selected}
        expected_nights = (Date.fromisoformat(state["checkOut"]) - Date.fromisoformat(state["checkIn"])).days
        candidates = [room for room in raw if room["hotelId"] in selected_ids and
                      room["availableRooms"] >= state["rooms"] and room["maxOccupancy"] >= state["guests"]]
        for room in candidates:
            if (room["nights"] != expected_nights or room["totalPrice"] != room["pricePerNight"] * expected_nights or
                    room["totalPrice"] * state["rooms"] > 9_007_199_254_740_991):
                raise AppError(502, "HOTEL_INVALID_RESPONSE", "Giá hoặc số đêm từ backend không nhất quán.")
        matched = sorted(
            [room for room in candidates
             if (state.get("maxPricePerNight") is None or room["pricePerNight"] <= state["maxPricePerNight"]) and
             (state.get("maxTotalPrice") is None or room["totalPrice"] * state["rooms"] <= state["maxTotalPrice"])],
            key=lambda room: (room["totalPrice"], room["roomTypeId"]),
        )
        rooms = []
        for room in matched[:3]:
            params = urlencode({
                "roomTypeId": room["roomTypeId"], "checkIn": state["checkIn"],
                "checkOut": state["checkOut"], "guestCount": state["guests"],
            })
            rooms.append({
                **room, "currency": "VND", "totalPricePerRoom": room["totalPrice"],
                "totalForRequestedRooms": room["totalPrice"] * state["rooms"],
                "requestedRooms": state["rooms"], "guestsPerRoom": state["guests"],
                "bookingPath": "/book?" + params if state["rooms"] == 1 else None,
                "reason": f"Còn {room['availableRooms']} phòng, sức chứa tối đa {room['maxOccupancy']} khách/phòng; "
                          f"{money(room['pricePerNight'])}/phòng/đêm.",
            })
        sources = [
            {"title": "Danh sách khách sạn đang hoạt động", "path": "/api/hotels"},
            {"title": "Giá và phòng trống từ backend", "path": "/api/availability/search"},
        ]
        alternatives = []
        if not rooms:
            if candidates:
                for room in sorted(candidates, key=lambda r: (r["totalPrice"], r["roomTypeId"]))[:2]:
                    params = urlencode({
                        "roomTypeId": room["roomTypeId"], "checkIn": state["checkIn"],
                        "checkOut": state["checkOut"], "guestCount": state["guests"],
                    })
                    total_for_rooms = room["totalPrice"] * state["rooms"]
                    alternatives.append({
                        "type": "budget",
                        "label": f"Gần ngân sách nhất: {room['roomTypeName']} · {room['hotelName']}",
                        "detail": f"{money(room['pricePerNight'])}/đêm · Tổng {money(total_for_rooms)} · Còn {room['availableRooms']} phòng",
                        "suggestedFilters": {
                            **{k: v for k, v in state.items() if k not in ("maxPricePerNight", "maxTotalPrice", "choices")},
                            "hotelId": room["hotelId"],
                        },
                        "bookingPath": "/book?" + params if state["rooms"] == 1 else None,
                    })
            else:
                base_in = Date.fromisoformat(state["checkIn"])
                base_out = Date.fromisoformat(state["checkOut"])
                for shift in (1, 2):
                    alt_in = (base_in + timedelta(days=shift)).isoformat()
                    alt_out = (base_out + timedelta(days=shift)).isoformat()
                    alt_state = {**state, "checkIn": alt_in, "checkOut": alt_out}
                    try:
                        alt_raw = self.hotel_client.availability(alt_state)
                    except AppError:
                        continue
                    alt_candidates = [
                        room for room in alt_raw
                        if room["hotelId"] in selected_ids
                        and room["availableRooms"] >= state["rooms"]
                        and room["maxOccupancy"] >= state["guests"]
                    ]
                    alt_within = [
                        room for room in alt_candidates
                        if (state.get("maxPricePerNight") is None or room["pricePerNight"] <= state["maxPricePerNight"])
                        and (state.get("maxTotalPrice") is None or room["totalPrice"] * state["rooms"] <= state["maxTotalPrice"])
                    ]
                    pool = alt_within or alt_candidates
                    if pool:
                        cheapest = min(pool, key=lambda r: (r["totalPrice"], r["roomTypeId"]))
                        alternatives.append({
                            "type": "date_shift",
                            "label": f"Thử đổi sang {alt_in} → {alt_out} (+{shift} ngày)",
                            "detail": f"Còn {len(pool)} loại phòng từ {money(cheapest['pricePerNight'])}/đêm ({cheapest['roomTypeName']} · {cheapest['hotelName']})",
                            "suggestedFilters": {
                                **{k: v for k, v in alt_state.items() if k != "choices"},
                                **({} if alt_within else {"maxPricePerNight": None, "maxTotalPrice": None}),
                            },
                        })
        if rooms:
            answer = (f"Tìm thấy {len(matched)} loại phòng phù hợp cho {state['checkIn']} → {state['checkOut']}. "
                      f"Hiển thị {len(rooms)} lựa chọn có tổng giá thấp nhất. Giá và phòng trống cần kiểm tra lại khi đặt." +
                      (" Luồng đặt phòng hiện tại chỉ hỗ trợ từng phòng; hãy chọn từng phòng hoặc liên hệ nhân viên."
                       if state["rooms"] > 1 else ""))
        elif alternatives:
            answer = ("Chưa có phòng trống khớp toàn bộ điều kiện hiện tại. "
                      "Dưới đây là các phương án thay thế gần nhất để bạn chọn nhanh:")
        else:
            answer = "Chưa có phòng trống phù hợp các điều kiện này. Bạn có thể đổi ngày, địa điểm hoặc ngân sách."
        extra = {
            "rooms": rooms, "sources": sources, "totalMatches": len(matched),
            "retrievedAt": iso_timestamp(self.now()),
        }
        if alternatives:
            extra["alternatives"] = alternatives
        return _response(
            "results" if rooms else "no_results", answer,
            {**state, "choices": [{"roomTypeId": row["roomTypeId"], "name": row["roomTypeName"],
                                   "hotelName": row["hotelName"]} for row in rooms]},
            extra,
        )

    def chat(self, body, access_token=None):
        only_keys(body, ("message", "context"))
        message = text(body.get("message"), "message", 2000)
        context = read_context(body.get("context", {}), self.config.timezone, self.now())
        parsed = self.extract_intent({"message": message, "context": context}, self.now())
        if parsed["intent"] == "unsupported":
            return _response(
                "unsupported",
                "Tôi có thể tìm/so sánh phòng, giải đáp hướng dẫn và đọc dữ liệu vận hành hoặc báo cáo theo quyền tài khoản. Với thao tác đặt/hủy/thanh toán, bạn vui lòng thực hiện trong ứng dụng.",
                context,
            )
        if parsed["intent"] == "faq":
            entry = faq(parsed.get("topic"))
            if not entry:
                raise AppError(502, "LLM_INVALID_RESPONSE", "Chưa có nội dung xác thực cho câu hỏi này.")
            return _response("faq", entry["answer"], context, {"sources": entry["sources"]})
        if parsed["unsupported"]:
            return _response(
                "clarification",
                "Dữ liệu hiện tại chưa đủ để kiểm chứng " +
                ", ".join(LIMITATIONS[item] for item in parsed["unsupported"]) +
                ". Bạn có muốn tìm theo địa điểm, ngày, số khách mỗi phòng và ngân sách trước không?",
                parsed["filters"], {"unsupported": parsed["unsupported"]},
            )
        if parsed["intent"] == "compare":
            return self.operations.compare({"filters": parsed["filters"], **parsed["comparison"]})
        if parsed["intent"] == "staff":
            return self.operations.staff(parsed["staff"], access_token)
        if parsed["intent"] == "report":
            return self.operations.report(parsed["report"], access_token)
        return self.search(parsed["filters"])

    def compare(self, body):
        return self.operations.compare(body)

    def staff(self, body, token):
        return self.operations.staff(body, token)

    def report(self, body, token):
        return self.operations.report(body, token)


def create_assistant(config, hotel_client, extract_intent, now=None):
    from datetime import datetime, timezone
    return Assistant(config, hotel_client, extract_intent, now or (lambda: datetime.now(timezone.utc)))
