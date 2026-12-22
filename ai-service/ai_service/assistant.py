from datetime import date as Date, timedelta
from urllib.parse import urlencode

from .contracts import read_context
from .errors import AppError, bad_request
from .knowledge import faq
from .operations import create_operations, money
from .validation import filters, iso_timestamp, normalize, only_keys, text, today_in

LABELS = {
    "location": "địa điểm hoặc khách sạn", "checkIn": "ngày nhận phòng",
    "checkOut": "ngày trả phòng", "guests": "số khách mỗi phòng",
}
LIMITATIONS = {
    "amenities": "tiện nghi", "proximity": "khoảng cách đến biển/địa danh",
    "accessibility": "điều kiện tiếp cận", "other": "yêu cầu bổ sung",
}
COASTAL_CUES = (
    "bien", "beach", "ocean", "sea", "dao", "vinh", "boi", "tam bien",
    "phu quoc", "da nang", "nha trang", "hoi an", "ha long", "hai phong",
    "vung tau", "mui ne", "quy nhon", "cam ranh", "cat ba", "phan thiet",
)
QUIET_CUES = (
    "yen tinh", "nghi duong", "resort", "spa", "thu gian", "retreat",
    "boutique", "villa", "rieng tu", "lang man", "thien nhien", "da lat",
    "sapa", "ninh binh", "hoi an", "phu quoc",
)
CITY_CUES = (
    "trung tam", "cong tac", "thanh pho", "city", "mua sam", "ha noi",
    "ho chi minh", "sai gon", "business", "executive",
)
VIBE_TRIGGERS = (
    "bien", "yen tinh", "nghi duong", "goi y", "tu van", "nen di dau",
    "dia diem", "resort", "spa", "nui", "lang man", "gia dinh", "thu gian",
)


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

    def _recommend(self, parsed, message, disclaimer=None):
        state = {"rooms": 1, **filters(parsed.get("filters") or {}, self.config.timezone, self.now())}
        nights = parsed.get("nights") or 1
        guests = state.get("guests") or 2
        rooms_count = state.get("rooms") or 1
        per_night_budget = state.get("maxPricePerNight")
        if per_night_budget is None and state.get("maxTotalPrice") is not None:
            per_night_budget = state["maxTotalPrice"] // max(1, nights * rooms_count)

        norm_msg = normalize(message)
        wants_coastal = any(cue in norm_msg for cue in ("bien", "beach", "ocean", "sea", "dao", "vinh", "tam bien"))
        wants_quiet = any(cue in norm_msg for cue in ("yen tinh", "nghi duong", "resort", "spa", "thu gian", "retreat", "rieng tu", "lang man"))
        wants_city = any(cue in norm_msg for cue in ("trung tam", "cong tac", "thanh pho", "mua sam", "city"))

        active_hotels = [h for h in self.hotel_client.hotels() if h.get("active")]
        hotel_by_id = {h["id"]: h for h in active_hotels}
        location_words = normalize(state["location"]).split() if state.get("location") else []

        try:
            all_room_types = self.hotel_client.room_types()
        except AppError:
            all_room_types = []

        scored_hotels = {}
        for rt in all_room_types:
            hotel = hotel_by_id.get(rt["hotelId"])
            if not hotel:
                continue
            if state.get("hotelId") and hotel["id"] != state["hotelId"]:
                continue
            hotel_hay = normalize(f"{hotel['name']} {hotel['address']}")
            if location_words and not all(w in hotel_hay.split() for w in location_words):
                continue
            if rt["maxOccupancy"] < guests:
                continue

            room_hay = normalize(f"{hotel['name']} {hotel['address']} {rt['name']} {rt.get('description', '')}")
            score = 0
            tags = []
            if wants_coastal and any(cue in room_hay for cue in COASTAL_CUES):
                score += 6
                tags.append("điểm đến biển")
            if wants_quiet and any(cue in room_hay for cue in QUIET_CUES):
                score += 5
                tags.append("nghỉ dưỡng yên tĩnh")
            if wants_city and any(cue in room_hay for cue in CITY_CUES):
                score += 4
                tags.append("trung tâm")

            price = rt["basePricePerNight"]
            within_budget = per_night_budget is None or price <= per_night_budget
            if within_budget:
                score += 4
            elif per_night_budget and price <= int(per_night_budget * 1.25):
                score += 1

            # Prefer one best room per hotel so recommendations span multiple destinations
            candidate = (score, within_budget, -price, rt, hotel, tags)
            prev = scored_hotels.get(hotel["id"])
            if prev is None or (candidate[0], candidate[1], candidate[2]) > (prev[0], prev[1], prev[2]):
                scored_hotels[hotel["id"]] = candidate

        ranked = sorted(
            scored_hotels.values(),
            key=lambda item: (-item[0], not item[1], item[3]["basePricePerNight"], item[4]["id"]),
        )
        picks = ranked[:3]

        today_date = Date.fromisoformat(today_in(self.config.timezone, self.now()))
        default_in = state.get("checkIn") or (today_date + timedelta(days=1)).isoformat()
        default_out = state.get("checkOut") or (Date.fromisoformat(default_in) + timedelta(days=nights)).isoformat()

        alternatives = []
        for _score, within_budget, _neg_price, rt, hotel, tags in picks:
            tag_note = f" · {', '.join(tags)}" if tags else ""
            rating_note = (
                f" · ★ {hotel['averageRating']:.1f} ({hotel['reviewCount']} đánh giá)"
                if hotel.get("averageRating") is not None and hotel.get("reviewCount")
                else ""
            )
            budget_note = "" if within_budget else " (nhỉnh hơn ngân sách nhẹ)"
            suggested = {
                **{k: v for k, v in state.items() if k != "choices"},
                "hotelId": hotel["id"],
                "location": hotel["name"],
                "checkIn": default_in,
                "checkOut": default_out,
                "guests": guests,
                "rooms": rooms_count,
            }
            if not within_budget:
                suggested.pop("maxPricePerNight", None)
                suggested.pop("maxTotalPrice", None)
            alternatives.append({
                "type": "recommendation",
                "label": f"{hotel['name']} — {rt['name']}",
                "detail": f"{hotel['address']}{rating_note} · Từ {money(rt['basePricePerNight'])}/đêm{budget_note}{tag_note} · Kiểm tra phòng {default_in} → {default_out}",
                "suggestedFilters": suggested,
            })

        # Persist recommended choices so follow-up "So sánh 3 khách sạn này" works seamlessly
        next_state = {
            **state,
            "choices": [
                {"roomTypeId": item[3]["id"], "name": item[3]["name"], "hotelName": item[4]["name"]}
                for item in picks
            ],
        }
        if not next_state.get("checkIn"):
            next_state["checkIn"] = default_in
            next_state["checkOut"] = default_out
        if not next_state.get("guests"):
            next_state["guests"] = guests

        missing = [key for key in ("checkIn", "checkOut") if key not in state]
        if "guests" not in state:
            missing.append("guests")

        reply_parts = []
        if parsed.get("reply"):
            reply_parts.append(parsed["reply"])
        elif picks:
            names = ", ".join(f"{item[4]['name']} ({item[4]['address']})" for item in picks[:3])
            reply_parts.append(f"Với nhu cầu của bạn, mình gợi ý một số điểm dừng chân phù hợp trong hệ thống LuxHotel như: {names}.")
        else:
            reply_parts.append("Mình có thể gợi ý khách sạn và tìm phòng trống theo nhu cầu của bạn.")

        if picks:
            reply_parts.append(
                "Bạn có thể bấm trực tiếp vào một gợi ý bên dưới để kiểm tra phòng trống, mở trang Tìm phòng, hoặc hỏi tiếp \"Trong 3 khách sạn này cái nào đáng tiền nhất?\" để mình so sánh chi tiết nhé."
            )
        if disclaimer:
            reply_parts.append(disclaimer)

        return _response(
            "clarification",
            " ".join(reply_parts),
            next_state,
            {
                "missing": missing,
                "alternatives": alternatives,
                "sources": [
                    {"title": "Danh sách khách sạn đang hoạt động", "path": "/api/hotels"},
                    {"title": "Danh mục hạng phòng & giá cơ sở", "path": "/api/room-types"},
                ],
                "retrievedAt": iso_timestamp(self.now()),
            },
        )

    def _hotel_qa(self, parsed, message, context):
        state = {**context, **filters(parsed.get("filters") or {}, self.config.timezone, self.now())}
        hotels = [h for h in self.hotel_client.hotels() if h.get("active")]
        hotel = None
        if state.get("hotelId"):
            hotel = next((h for h in hotels if h["id"] == state["hotelId"]), None)
        if not hotel and state.get("location"):
            words = normalize(state["location"]).split()
            hotel = next(
                (h for h in hotels if words and all(w in normalize(f"{h['name']} {h['address']}").split() for w in words)),
                None,
            )
        try:
            all_rooms = self.hotel_client.room_types()
        except AppError:
            all_rooms = []
        hotel_rooms = [rt for rt in all_rooms if hotel and rt["hotelId"] == hotel["id"]]

        insights = []
        table = None
        if hotel:
            rating_str = (
                f"★ {hotel['averageRating']:.1f}/5 ({hotel['reviewCount']} đánh giá)"
                if hotel.get("averageRating") is not None and hotel.get("reviewCount")
                else "Chưa có đánh giá"
            )
            insights.append({
                "level": "info",
                "title": f"{hotel['name']} · {rating_str}",
                "detail": f"Địa chỉ: {hotel['address']}. Giờ nhận phòng tiêu chuẩn từ 14:00, trả phòng trước 12:00. Miễn phí hủy trước 24h so với giờ nhận phòng.",
            })
        if hotel_rooms:
            table = {
                "columns": ["Hạng phòng", "Sức chứa", "Giá cơ sở/đêm", "Mô tả & tiện ích"],
                "rows": [
                    [
                        rt["name"],
                        f"{rt['standardOccupancy']}–{rt['maxOccupancy']} khách",
                        money(rt["basePricePerNight"]),
                        (rt.get("description") or "Phòng tiêu chuẩn đầy đủ tiện nghi.")[:240],
                    ]
                    for rt in hotel_rooms[:5]
                ],
            }
            guests = state.get("guests") or 2
            suitable = [rt for rt in hotel_rooms if rt["maxOccupancy"] >= guests]
            if suitable:
                insights.append({
                    "level": "positive",
                    "title": f"Phù hợp cho {guests} khách ({len(suitable)} hạng phòng)",
                    "detail": "Các hạng phòng phù hợp: " + ", ".join(f"{rt['name']} (tối đa {rt['maxOccupancy']} khách)" for rt in suitable[:3]) + ". Chi tiết bữa sáng/phụ thu vui lòng kiểm tra mô tả phòng hoặc xác nhận với lễ tân khi nhận phòng.",
                })

        answer = parsed.get("reply") or (
            f"Thông tin chi tiết về {hotel['name']}:" if hotel
            else "Dưới đây là thông tin tham khảo từ hệ thống LuxHotel. Bạn có thể chọn một khách sạn cụ thể để mình kiểm tra chi tiết từng hạng phòng nhé."
        )
        return _response(
            "clarification",
            answer,
            state,
            {
                "insights": insights,
                **({"table": table} if table else {}),
                "sources": [
                    {"title": "Thông tin khách sạn", "path": "/api/hotels"},
                    {"title": "Thông tin loại phòng", "path": "/api/room-types"},
                ],
                "retrievedAt": iso_timestamp(self.now()),
            },
        )

    def _post_booking(self, parsed, message, context):
        booking = context.get("booking")
        metrics = []
        insights = []
        nights = parsed.get("nights") or 1
        if booking:
            if booking.get("checkIn") and booking.get("checkOut"):
                try:
                    nights = max(1, (Date.fromisoformat(booking["checkOut"]) - Date.fromisoformat(booking["checkIn"])).days)
                except ValueError:
                    nights = 1
            if booking.get("code"):
                metrics.append({"label": "Mã đặt phòng", "value": booking["code"]})
            if booking.get("hotelName"):
                metrics.append({"label": "Khách sạn", "value": booking["hotelName"]})
            if booking.get("roomTypeName"):
                metrics.append({"label": "Hạng phòng", "value": booking["roomTypeName"]})
            if booking.get("checkIn") and booking.get("checkOut"):
                metrics.append({"label": "Lịch lưu trú", "value": f"{booking['checkIn']} → {booking['checkOut']} ({nights} đêm)"})
            if booking.get("guestCount"):
                metrics.append({"label": "Số khách", "value": f"{booking['guestCount']} khách"})
            if booking.get("totalPrice") is not None:
                metrics.append({"label": "Tổng tiền", "value": money(booking["totalPrice"])})
            insights.append({
                "level": "info",
                "title": "Lưu ý nhận / trả phòng & chính sách",
                "detail": "Nhận phòng từ 14:00 · Trả phòng trước 12:00. Mang theo CCCD/Hộ chiếu trùng tên người đặt. Miễn phí hủy trước 24h (hủy trễ áp dụng phí 20% theo quy định).",
            })

        if parsed.get("reply"):
            answer = parsed["reply"]
        elif booking:
            hotel_name = booking.get("hotelName", "khách sạn đã đặt")
            room_name = booking.get("roomTypeName", "hạng phòng đã chọn")
            days = nights + 1
            answer = (
                f"Tóm tắt kỳ nghỉ {days} ngày {nights} đêm của bạn tại {hotel_name} ({room_name}):\n"
                f"• Ngày 1: Check-in từ 14:00, nghỉ ngơi tận hưởng tiện ích khách sạn, chiều dạo biển/tham quan khu vực lân cận, tối thưởng thức ẩm thực đặc sản địa phương.\n"
                f"• Ngày {days}: Dùng bữa sáng, thư giãn buổi sáng và làm thủ tục trả phòng trước 12:00.\n"
                f"Bạn có thể hỏi thêm mình về quán ăn ngon gần {hotel_name}, lịch trình chi tiết hơn hoặc quy định nhận/trả phòng nhé!"
            )
        else:
            answer = (
                "Mình sẵn sàng hỗ trợ tóm tắt đặt phòng, lên lịch trình du lịch, gợi ý quán ăn địa phương và giải đáp chính sách nhận/trả phòng. "
                "Bạn có thể bấm nút 'Lên lịch trình & hỗ trợ kỳ nghỉ' từ đơn trong mục Đặt phòng của tôi hoặc cho mình biết tên khách sạn & số ngày ở nhé!"
            )

        return _response(
            "clarification",
            answer,
            context,
            {
                **({"metrics": metrics} if metrics else {}),
                **({"insights": insights} if insights else {}),
                "sources": [{"title": "Thông tin đặt phòng & tư vấn kỳ nghỉ LuxHotel", "path": "/desktop/bookings"}],
                "retrievedAt": iso_timestamp(self.now()),
            },
        )

    def chat(self, body, access_token=None):
        only_keys(body, ("message", "context"))
        message = text(body.get("message"), "message", 2000)
        context = read_context(body.get("context", {}), self.config.timezone, self.now())
        parsed = self.extract_intent({"message": message, "context": context}, self.now())
        if parsed["intent"] == "unsupported":
            return _response(
                "unsupported",
                parsed.get("reply") or (
                    "Mình có thể gợi ý địa điểm nghỉ dưỡng, tìm & so sánh phòng trống, giải đáp quy trình đặt phòng/VNPay, "
                    "lên lịch trình sau khi đặt phòng, hoặc hỗ trợ số liệu lễ tân & báo cáo theo quyền tài khoản. "
                    "Với thao tác đặt, hủy hoặc thanh toán, bạn thực hiện trực tiếp trong ứng dụng nhé."
                ),
                context,
            )
        if parsed["intent"] == "faq":
            entry = faq(parsed.get("topic"))
            if not entry:
                raise AppError(502, "LLM_INVALID_RESPONSE", "Chưa có nội dung xác thực cho câu hỏi này.")
            return _response("faq", entry["answer"], context, {"sources": entry["sources"]})
        if parsed["intent"] == "post_booking":
            return self._post_booking(parsed, message, context)
        if parsed["intent"] == "hotel_qa":
            return self._hotel_qa(parsed, message, context)

        disclaimer = None
        if parsed["unsupported"]:
            disclaimer = (
                "Lưu ý nhỏ: dữ liệu hệ thống chưa kiểm chứng chi tiết " +
                ", ".join(LIMITATIONS[item] for item in parsed["unsupported"]) +
                ", nhưng mình vẫn lọc theo các tiêu chí còn lại để bạn tham khảo."
            )

        if parsed["intent"] == "recommend":
            return self._recommend(parsed, message, disclaimer=disclaimer)
        if parsed["intent"] == "compare":
            comp = dict(parsed["comparison"])
            if len(comp.get("roomTypeIds") or []) < 2 and len(context.get("choices") or []) >= 2:
                comp["roomTypeIds"] = [c["roomTypeId"] for c in context["choices"][:3]]
            merged_filters = {**{k: v for k, v in context.items() if k in ("location", "hotelId", "checkIn", "checkOut", "guests", "rooms", "maxPricePerNight", "maxTotalPrice")}, **parsed["filters"]}
            return self.operations.compare({"filters": merged_filters, **comp}, advice=parsed.get("reply"))
        if parsed["intent"] == "staff":
            return self.operations.staff(parsed["staff"], access_token)
        if parsed["intent"] == "report":
            return self.operations.report(parsed["report"], access_token)

        # Search intent: if user hasn't picked a hotel/location yet and expressed travel preferences,
        # proactively recommend matching destinations/hotels instead of returning a dry missing-fields prompt.
        f = parsed["filters"]
        norm_msg = normalize(message)
        if (not f.get("hotelId") and not f.get("location")) and (
            any(trigger in norm_msg for trigger in VIBE_TRIGGERS) or parsed.get("reply") or disclaimer
        ):
            return self._recommend(parsed, message, disclaimer=disclaimer)

        result = self.search(f)
        if disclaimer:
            result["answer"] = f"{result['answer']} {disclaimer}"
            result["unsupported"] = parsed["unsupported"]
        elif parsed.get("reply") and result["kind"] == "clarification":
            result["answer"] = f"{parsed['reply']} {result['answer']}"
        return result

    def compare(self, body):
        return self.operations.compare(body)

    def staff(self, body, token):
        return self.operations.staff(body, token)

    def report(self, body, token):
        return self.operations.report(body, token)


def create_assistant(config, hotel_client, extract_intent, now=None):
    from datetime import datetime, timezone
    return Assistant(config, hotel_client, extract_intent, now or (lambda: datetime.now(timezone.utc)))
