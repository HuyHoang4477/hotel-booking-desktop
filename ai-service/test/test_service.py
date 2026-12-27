import json
import threading
import unittest
from dataclasses import replace
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from ai_service.assistant import create_assistant
from ai_service.config import load_config
from ai_service.errors import AppError
from ai_service.hotel_client import create_hotel_client
from ai_service.intent import create_intent_extractor
from ai_service.server import create_server

NOW = datetime(2030, 1, 10, 3, tzinfo=timezone.utc)
FILTERS = {
    "location": "Đà Nẵng", "checkIn": "2030-02-01", "checkOut": "2030-02-03",
    "guests": 2, "rooms": 1,
}
HOTELS = [
    {"id": 1, "name": "LuxHotel Đà Nẵng", "address": "Đà Nẵng", "active": True},
    {"id": 2, "name": "LuxHotel Hà Nội", "address": "Hà Nội", "active": True},
    {"id": 3, "name": "Đà Nẵng đóng cửa", "address": "Đà Nẵng", "active": False},
]
ROOM = {
    "hotelId": 1, "hotelName": "LuxHotel Đà Nẵng", "roomTypeId": 11, "roomTypeName": "Deluxe",
    "standardOccupancy": 2, "maxOccupancy": 3, "availableRooms": 4, "nights": 2,
    "pricePerNight": 800000, "totalPrice": 1600000,
}
SUITE = {
    **ROOM, "roomTypeId": 12, "roomTypeName": "Suite", "maxOccupancy": 5,
    "pricePerNight": 1200000, "totalPrice": 2400000,
}
TYPES = [
    {"id": row["roomTypeId"], "hotelId": 1, "hotelName": row["hotelName"], "name": row["roomTypeName"],
     "description": "Mô tả phòng", "standardOccupancy": row["standardOccupancy"],
     "maxOccupancy": row["maxOccupancy"], "basePricePerNight": row["pricePerNight"]}
    for row in (ROOM, SUITE)
]


def cfg(**kwargs):
    return replace(load_config({}), **kwargs)


def make_intent(**changes):
    return {
        "intent": "search",
        "filters": {key: None for key in (
            "location", "hotelId", "checkIn", "checkOut", "guests", "rooms",
            "maxPricePerNight", "maxTotalPrice",
        )} | FILTERS,
        "topic": None, "unsupported": [],
    } | changes


def model_completion(value):
    return {"choices": [{"finish_reason": "stop",
                         "message": {"content": json.dumps(value, ensure_ascii=False)}}]}


class FixtureHotel:
    def __init__(self):
        self.role, self.assigned = "ROLE_STAFF", 1
        self.booking_calls = []

    def hotels(self):
        return HOTELS

    def room_types(self):
        return TYPES

    def availability(self, _filters):
        return [ROOM, SUITE]

    def session(self, token):
        if not token:
            raise AppError(401, "AUTH_REQUIRED", "Login required.")
        return {"userId": 1, "role": self.role, "assignedHotelId": self.assigned}

    def bookings(self, hotel_id, token):
        self.booking_calls.append((hotel_id, token))
        return [{
            "id": 1, "code": "A1", "roomTypeName": "Deluxe", "hotelName": "LuxHotel",
            "checkIn": "2030-01-10", "checkOut": "2030-01-12",
            "guestCount": 2, "status": "CONFIRMED",
        }]

    def occupancy(self, query, _token):
        return {
            "hotelId": 1, "hotelName": "LuxHotel", **query,
            "periods": [{"periodLabel": "2029-11", "totalRoomNights": 100,
                         "bookedRoomNights": 30, "occupancyRate": 30}],
        }

    def summary(self, _token):
        return {
            "totalBookingsToday": 1, "totalBookingsAll": 3, "confirmedBookingsToday": 1,
            "pendingBookingsToday": 0, "revenueToday": 1000000, "revenueThisMonth": 9000000,
            "totalHotels": 1, "totalRooms": 8, "totalUsers": 3,
        }


def assistant(config=None, hotel=None, extractor=None):
    config = config or cfg()
    hotel = hotel or FixtureHotel()
    return create_assistant(
        config, hotel, extractor or (lambda _request, _now: make_intent()), lambda: NOW,
    ), hotel


def stop(server, thread):
    server.shutdown()
    thread.join(timeout=3)
    server.server_close()


class FixtureHandler(BaseHTTPRequestHandler):
    respond = None

    def log_message(self, _format, *_args):
        pass

    def do_GET(self):
        self._reply()

    def do_POST(self):
        self._reply()

    def _reply(self):
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        status, value = self.respond(self.path, self.command, self.headers, body)
        raw = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


class ServiceTests(unittest.TestCase):
    def test_search_validates_filters_and_uses_real_backend_data(self):
        service, _hotel = assistant()
        result = service.search({**FILTERS, "location": "da nang"})
        self.assertEqual([room["roomTypeId"] for room in result["rooms"]], [11, 12])
        self.assertEqual(result["rooms"][0]["totalForRequestedRooms"], 1600000)
        self.assertIn("guestCount=2", result["rooms"][0]["bookingPath"])
        self.assertEqual(service.search({"location": "Đà Nẵng"})["missing"], ["checkIn", "checkOut", "guests"])
        with self.assertRaises(AppError):
            service.search({**FILTERS, "checkIn": "2030-02-30"})

    def test_compare_staff_and_report_preserve_scope_and_data(self):
        service, hotel = assistant()
        compared = service.compare({"filters": FILTERS, "roomTypeIds": [11, 12]})
        self.assertEqual(compared["comparison"]["recommendedRoomTypeId"], 11)
        self.assertEqual(service.staff({"task": "arrivals"}, "staff")["table"]["rows"][0][0], "A1")
        self.assertEqual(hotel.booking_calls, [(1, "staff")])
        with self.assertRaises(AppError) as denied:
            service.staff({"hotelId": 2}, "staff")
        self.assertEqual(denied.exception.status, 403)
        hotel.role = "ROLE_ADMIN"
        report = service.report({"hotelId": 1, "from": "2029-11-01", "to": "2029-11-30"}, "admin")
        self.assertEqual(report["comparison"], None)
        self.assertEqual(report["metrics"][0]["value"], "30.00%")

    def test_recommend_and_soft_unsupported_are_flexible(self):
        service, _hotel = assistant(extractor=lambda *_: make_intent(
            intent="recommend",
            filters={
                "location": None, "hotelId": None, "checkIn": None, "checkOut": None,
                "guests": 2, "rooms": 1, "maxPricePerNight": 3000000, "maxTotalPrice": 3000000,
            },
            nights=1,
            reply="Với nhu cầu đi biển yên tĩnh 2 ngày 1 đêm khoảng 3 triệu cho 2 người, Đà Nẵng là lựa chọn rất hợp lý.",
        ))
        result = service.chat({
            "message": "Tôi muốn đi nghỉ dưỡng 2 ngày 1 đêm, ngân sách khoảng 3 triệu cho 2 người. Tôi thích biển, không gian yên tĩnh, có thể gợi ý địa điểm không"
        })
        self.assertEqual(result["kind"], "clarification")
        self.assertIn("Đà Nẵng", result["answer"])
        self.assertTrue(len(result["alternatives"]) >= 1)
        self.assertEqual(result["alternatives"][0]["type"], "recommendation")
        self.assertEqual(result["alternatives"][0]["suggestedFilters"]["hotelId"], 1)

        # Even if LLM tags proximity as unsupported, search should still run with a soft disclaimer
        service2, _hotel2 = assistant(extractor=lambda *_: make_intent(unsupported=["proximity"]))
        res2 = service2.chat({"message": "Tìm phòng gần biển Đà Nẵng"})
        self.assertEqual(res2["kind"], "results")
        self.assertTrue(len(res2["rooms"]) >= 1)
        self.assertIn("Lưu ý nhỏ", res2["answer"])

    def test_hotel_qa_compare_and_post_booking_concierge(self):
        # Step 4: compare auto-uses context.choices and includes LLM advice + rating/cancellation rows
        comp_service, _ = assistant(extractor=lambda *_: make_intent(
            intent="compare",
            comparison={"roomTypeIds": [], "preference": "price"},
            reply="Deluxe đáng tiền hơn cho cặp đôi 2 người, còn Suite hợp nếu muốn không gian rộng.",
        ))
        compared = comp_service.chat({
            "message": "Trong 2 phòng này cái nào đáng tiền nhất?",
            "context": {
                **FILTERS,
                "choices": [
                    {"roomTypeId": 11, "name": "Deluxe", "hotelName": "LuxHotel Đà Nẵng"},
                    {"roomTypeId": 12, "name": "Suite", "hotelName": "LuxHotel Đà Nẵng"},
                ],
            },
        })
        self.assertEqual(compared["kind"], "comparison")
        self.assertIn("Deluxe đáng tiền hơn", compared["answer"])
        row_labels = [row[0] for row in compared["table"]["rows"]]
        self.assertIn("Đánh giá", row_labels)
        self.assertIn("Chính sách hủy", row_labels)

        # Step 5: hotel_qa answers room suitability & breakfast using real hotel room types
        qa_service, _ = assistant(extractor=lambda *_: make_intent(
            intent="hotel_qa",
            filters={**FILTERS, "hotelId": 1},
            reply="Phòng Deluxe chứa tối đa 3 khách nên rất phù hợp cho 2 người.",
        ))
        qa = qa_service.chat({
            "message": "Phòng này có bao gồm bữa sáng không? Đi 2 người có phù hợp không?",
            "context": {"hotelId": 1, "location": "LuxHotel Đà Nẵng"},
        })
        self.assertIn("Phòng Deluxe", qa["answer"])
        self.assertTrue(len(qa["table"]["rows"]) >= 1)

        # Step 7: post_booking reads booking context and returns summary metrics + itinerary
        pb_service, _ = assistant(extractor=lambda *_: make_intent(
            intent="post_booking",
            reply="Lịch trình 2 ngày 1 đêm Đà Nẵng: Ngày 1 tắm biển Mỹ Khê, tối ăn hải sản; Ngày 2 ngắm bình minh và check-out trước 12:00.",
        ))
        pb = pb_service.chat({
            "message": "Tóm tắt đặt phòng và gợi ý lịch trình du lịch giúp mình",
            "context": {
                "booking": {
                    "id": 99, "code": "LUX-99", "hotelName": "LuxHotel Đà Nẵng",
                    "roomTypeName": "Deluxe", "checkIn": "2030-02-01", "checkOut": "2030-02-02",
                    "guestCount": 2, "status": "CONFIRMED", "totalPrice": 800000,
                },
            },
        })
        self.assertIn("Lịch trình 2 ngày 1 đêm", pb["answer"])
        self.assertEqual(pb["metrics"][0]["value"], "LUX-99")
        self.assertEqual(pb["state"]["booking"]["code"], "LUX-99")

    def test_faq_is_curated_and_chat_rejects_bad_model_contract(self):
        service, _hotel = assistant(extractor=lambda *_: make_intent(intent="faq", topic="cancellation"))
        self.assertIn("không xác nhận quyền hoàn tiền", service.chat({"message": "hủy?"})["answer"])
        model_config = cfg(llm_api_key="test-key", llm_model="test-model")
        upstream = ThreadingHTTPServer(("127.0.0.1", 0), FixtureHandler)
        thread = threading.Thread(target=upstream.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(stop, upstream, thread)
        FixtureHandler.respond = lambda *_: (200, model_completion(make_intent(
            filters=make_intent()["filters"] | {"unknown": "invalid"},
        )))
        extractor = create_intent_extractor(replace(
            model_config, llm_base_url=f"http://127.0.0.1:{upstream.server_address[1]}",
        ))
        with self.assertRaises(AppError) as invalid:
            extractor({"message": "Tìm phòng", "context": {}}, NOW)
        self.assertEqual(invalid.exception.code, "LLM_INVALID_RESPONSE")

    def test_config_exposure_and_model_options(self):
        with self.assertRaisesRegex(ValueError, "AI_SERVICE_TOKEN"):
            load_config({"AI_HOST": "0.0.0.0"})
        with self.assertRaisesRegex(ValueError, "32"):
            load_config({"AI_SERVICE_TOKEN": "short"})
        with self.assertRaisesRegex(ValueError, "LLM_MODEL"):
            load_config({"LLM_API_KEY": "key"})
        with self.assertRaisesRegex(ValueError, "HTTPS"):
            load_config({"LLM_BASE_URL": "http://remote.example/v1"})

    def test_http_health_auth_origin_validation_and_json_contract(self):
        token = "t" * 32
        config = cfg(port=0, token=token)
        server = create_server(config, assistant(config)[0])
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(stop, server, thread)
        base = f"http://127.0.0.1:{server.server_address[1]}"
        health = json.loads(urlopen(base + "/health").read())
        self.assertEqual(health["status"], "ok")

        def post(path, value, headers=None):
            request = Request(
                base + path, data=json.dumps(value).encode(),
                headers={"Content-Type": "application/json", **(headers or {})},
            )
            try:
                return urlopen(request)
            except HTTPError as error:
                return error

        self.assertEqual(post("/v1/search", {"filters": FILTERS}).status, 401)
        result = post("/v1/search", {"filters": FILTERS}, {"Authorization": "Bearer " + token})
        self.assertEqual(result.status, 200)
        self.assertEqual(result.headers["cache-control"], "no-store")
        self.assertEqual(json.loads(result.read())["rooms"][0]["totalForRequestedRooms"], 1600000)
        self.assertEqual(post("/v1/faq", {"topic": "bad"}, {"Authorization": "Bearer " + token}).status, 400)
        self.assertEqual(post("/v1/search", {"filters": FILTERS}, {
            "Authorization": "Bearer " + token, "Origin": "https://attacker.test",
        }).status, 403)
        oversized = Request(
            base + "/v1/chat", data=b'{"message":"' + b"x" * 17000 + b'"}',
            headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
        )
        try:
            urlopen(oversized)
        except HTTPError as error:
            self.assertEqual(error.code, 413)
        else:
            self.fail("Oversized body should be rejected.")
        for _ in range(27):
            self.assertEqual(post("/v1/faq", {"topic": "payment"}, {
                "Authorization": "Bearer " + token,
            }).status, 200)
        self.assertEqual(post("/v1/faq", {"topic": "payment"}, {
            "Authorization": "Bearer " + token,
        }).status, 429)

    def test_http_client_maps_http_exception_to_502(self):
        import socket
        import threading
        from ai_service.errors import AppError
        from ai_service.http_client import request_json

        listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        listener.bind(("127.0.0.1", 0))
        listener.listen(2)
        port = listener.getsockname()[1]

        def serve():
            conn, _ = listener.accept()
            with conn:
                conn.recv(1024)
                conn.sendall(b"GARBAGE\r\n\r\n")

        thread = threading.Thread(target=serve, daemon=True)
        thread.start()
        try:
            with self.assertRaises(AppError) as ctx:
                request_json(f"http://127.0.0.1:{port}/test", timeout_ms=2000, label="HOTEL")
            self.assertEqual(ctx.exception.status, 502)
            self.assertEqual(ctx.exception.code, "HOTEL_INVALID_RESPONSE")
        finally:
            listener.close()


if __name__ == "__main__":
    unittest.main()
