import base64
import json
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
RUNTIME = ROOT / "runtime"
TODAY = datetime.now(ZoneInfo("Asia/Bangkok")).date()
HOTEL = {"id": 1, "name": "LuxStay Đà Nẵng · dữ liệu kiểm thử", "address": "Đà Nẵng", "active": True}
ROOMS = [
    {"id": 11, "hotelId": 1, "hotelName": HOTEL["name"], "name": "Deluxe", "description": "Mô tả phòng dùng để kiểm thử giao diện.",
     "standardOccupancy": 2, "maxOccupancy": 3, "basePricePerNight": 800000},
    {"id": 12, "hotelId": 1, "hotelName": HOTEL["name"], "name": "Suite", "description": "Phòng rộng hơn trong dữ liệu kiểm thử.",
     "standardOccupancy": 2, "maxOccupancy": 5, "basePricePerNight": 1200000},
]


def shift(days):
    return (TODAY + timedelta(days=days)).isoformat()


def b64(value):
    return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")


TOKENS = {
    role: b64({"alg": "HS256"}) + "." + b64({
        "uid": index, "role": "ROLE_" + role, "hid": 1,
        "type": "ACCESS", "exp": int(time.time()) + 3600,
    }) + ".fixture"
    for index, role in enumerate(("GUEST", "STAFF", "ADMIN"), 1)
}


class BackendFixture(BaseHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass

    def do_GET(self):
        url = urlsplit(self.path)
        query = parse_qs(url.query)
        token = self.headers.get("Authorization", "").removeprefix("Bearer ")
        role = next((name for name, value in TOKENS.items() if token == value), None)

        def send(value, status=200):
            body = json.dumps(value, ensure_ascii=False).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        if url.path == "/api/hotels":
            return send([HOTEL])
        if url.path == "/api/room-types":
            return send(ROOMS)
        if url.path == "/api/availability/search":
            nights = (datetime.fromisoformat(query["checkOut"][0]) -
                      datetime.fromisoformat(query["checkIn"][0])).days
            return send([{
                "hotelId": 1, "hotelName": HOTEL["name"], "roomTypeId": room["id"],
                "roomTypeName": room["name"], "standardOccupancy": room["standardOccupancy"],
                "maxOccupancy": room["maxOccupancy"], "availableRooms": 4, "nights": nights,
                "pricePerNight": room["basePricePerNight"], "totalPrice": room["basePricePerNight"] * nights,
            } for room in ROOMS])
        if role is None:
            return send({}, 401)
        if url.path == "/api/auth/me":
            return send({"userId": ("GUEST", "STAFF", "ADMIN").index(role) + 1,
                         "role": "ROLE_" + role, "assignedHotelId": 1})
        if role == "GUEST":
            return send({}, 403)
        if url.path == "/api/admin/bookings":
            return send([{
                "id": 1, "code": "FIXTURE-001", "roomTypeName": "Deluxe",
                "hotelName": HOTEL["name"], "checkIn": TODAY.isoformat(),
                "checkOut": shift(2), "guestCount": 2, "status": "CONFIRMED",
            }])
        if role != "ADMIN":
            return send({}, 403)
        if url.path == "/api/reports/occupancy":
            start = query["from"][0]
            return send({
                "hotelId": 1, "hotelName": HOTEL["name"], "from": start,
                "to": query["to"][0], "groupBy": query["groupBy"][0],
                "periods": [{"periodLabel": start[:7], "totalRoomNights": 100,
                             "bookedRoomNights": 30, "occupancyRate": 30}],
            })
        if url.path == "/api/admin/dashboard/summary":
            return send({
                "totalBookingsToday": 1, "totalBookingsAll": 3, "confirmedBookingsToday": 1,
                "pendingBookingsToday": 0, "revenueToday": 1600000, "revenueThisMonth": 8000000,
                "totalHotels": 1, "totalRooms": 8, "totalUsers": 3,
            })
        send({}, 404)


def start(server):
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return thread


def stop(server, thread):
    server.shutdown()
    thread.join(timeout=3)
    server.server_close()


def request_json(url, payload=None, headers=None):
    request = Request(url, data=None if payload is None else json.dumps(payload).encode(),
                      headers=headers or {})
    try:
        with urlopen(request, timeout=5) as response:
            return response.status, json.loads(response.read())
    except HTTPError as error:
        return error.code, json.loads(error.read())


def main():
    if not (RUNTIME / "server.js").is_file():
        raise RuntimeError("Run npm run build first.")
    sys.path.insert(0, str(ROOT / "ai-service"))
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js is required to serve the built Next.js frontend.")
    from ai_service.assistant import create_assistant
    from ai_service.config import load_config
    from ai_service.hotel_client import create_hotel_client
    from ai_service.intent import create_intent_extractor
    from ai_service.server import create_server

    backend = ThreadingHTTPServer(("127.0.0.1", 0), BackendFixture)
    backend_thread = start(backend)
    backend_url = f"http://127.0.0.1:{backend.server_address[1]}"
    config = load_config({"HOTEL_API_URL": backend_url, "AI_SERVICE_TOKEN": "fixture-service-token-" * 3})
    service = create_server(config, create_assistant(config, create_hotel_client(config), create_intent_extractor(config)))
    service_thread = start(service)
    service_url = f"http://127.0.0.1:{service.server_address[1]}"
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    web_url = f"http://127.0.0.1:{port}"
    process = subprocess.Popen(
        [node, str(RUNTIME / "server.js")], cwd=RUNTIME, env={
            **os.environ, "NODE_ENV": "production", "HOSTNAME": "127.0.0.1",
            "PORT": str(port), "DESKTOP_RUNTIME": "0", "HOTEL_API_URL": backend_url,
            "AI_SERVICE_URL": service_url, "AI_SERVICE_TOKEN": config.token,
        }, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        for _ in range(120):
            try:
                status, _ = request_json(web_url + "/api/ai/status")
                if status == 200:
                    break
            except (URLError, TimeoutError, ValueError):
                pass
            if process.poll() is not None:
                raise RuntimeError("Next.js preview exited before becoming ready.")
            time.sleep(0.5)
        else:
            raise RuntimeError("Next.js preview did not start.")
        with urlopen(web_url + "/desktop/assistant", timeout=10) as response:
            if "Trợ lý LuxStay" not in response.read().decode():
                raise AssertionError("Assistant page marker not found.")

        def call(action, body, role=None, expected=200):
            headers = {"Content-Type": "application/json", "Origin": web_url}
            if role:
                headers["Cookie"] = "hbs_access_token=" + TOKENS[role]
            status, result = request_json(web_url + "/api/ai/" + action, body, headers)
            if status != expected:
                raise AssertionError(f"{action} / {role or 'public'} expected {expected}, got {status}: {result}")
            print(f"PASS Next.js {action} / {role or 'public'} / {expected}")
            return result

        filters = {"location": "Đà Nẵng", "checkIn": shift(7), "checkOut": shift(9), "guests": 2, "rooms": 1}
        assert len(call("search", {"filters": filters})["rooms"]) == 2
        assert call("compare", {"filters": filters, "roomTypeIds": [11, 12]})["comparison"]["recommendedRoomTypeId"] == 11
        assert call("faq", {"topic": "payment"})["kind"] == "faq"
        assert call("staff", {"task": "arrivals"}, "STAFF")["table"]["rows"][0][0] == "FIXTURE-001"
        call("staff", {"hotelId": 2}, "STAFF", 403)
        call("reports", {"metric": "overview"}, "STAFF", 403)
        call("reports", {"metric": "occupancy", "hotelId": 1, "from": shift(-30), "to": shift(-1),
                         "compareFrom": shift(-60), "compareTo": shift(-31)}, "ADMIN")
        call("reports", {"metric": "revenue"}, "ADMIN")
        call("chat", {"message": "Tìm phòng"}, expected=503)
        call("staff", {}, expected=401)
        print("Desktop AI smoke passed. Fixture only; no real backend or AI API calls.")
        if "--preview" in sys.argv:
            print(f"PREVIEW_URL={web_url}/desktop/assistant")
            time.sleep(600)
    finally:
        process.terminate()
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        stop(service, service_thread)
        stop(backend, backend_thread)


if __name__ == "__main__":
    try:
        main()
    except (AssertionError, OSError, RuntimeError, URLError) as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1) from None
