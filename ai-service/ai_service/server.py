import hmac
import json
import logging
import socket
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .errors import AppError, bad_request
from .knowledge import faq
from .validation import only_keys

logger = logging.getLogger("luxstay.ai_service")
ROUTES = ("/v1/chat", "/v1/search", "/v1/compare", "/v1/staff", "/v1/reports", "/v1/faq")


def create_server(config, assistant, log=None):
    log = log or logger
    clients = {}
    clients_lock = threading.Lock()
    slots = threading.BoundedSemaphore(8)

    class ServiceHTTPServer(ThreadingHTTPServer):
        address_family = socket.AF_INET6 if ":" in config.host else socket.AF_INET

        def handle_error(self, _request, _client_address):
            error = sys.exc_info()[1]
            if isinstance(error, (BrokenPipeError, ConnectionResetError, TimeoutError)):
                return
            log.error(json.dumps({"code": "HTTP_INTERNAL_ERROR"}))

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        server_version = "LuxHotelAI"

        def setup(self):
            super().setup()
            self.connection.settimeout(10)
            self._requests_handled = 0

        def handle_one_request(self):
            if self._requests_handled >= 100:
                self.close_connection = True
                return
            self._requests_handled += 1
            super().handle_one_request()
            if self._requests_handled >= 100:
                self.close_connection = True

        def log_message(self, _format, *_args):
            return

        def _send(self, status, payload, request_id, extra=None):
            body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Request-Id", request_id)
            self.send_header("Content-Length", str(len(body)))
            for key, value in (extra or {}).items():
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(body)

        def _authorized(self):
            if not config.token:
                return True
            actual = self.headers.get("Authorization", "").encode("utf-8")
            expected = ("Bearer " + config.token).encode("utf-8")
            return hmac.compare_digest(actual, expected)

        def _check_backend(self):
            backend = self.headers.get("x-hotel-backend-url")
            if backend and backend.rstrip("/") != config.hotel_base_url:
                raise AppError(
                    409, "BACKEND_MISMATCH",
                    "Trợ lý đang kết nối máy chủ khác. Hãy đồng bộ HOTEL_API_URL của AI service với ứng dụng.",
                )

        def _read_json(self):
            if self.headers.get("Transfer-Encoding"):
                raise bad_request("Không thể đọc yêu cầu.")
            raw_length = self.headers.get("Content-Length")
            try:
                length = int(raw_length or "0")
            except ValueError:
                raise bad_request("Không thể đọc yêu cầu.") from None
            if length < 0:
                raise bad_request("Không thể đọc yêu cầu.")
            if length > config.body_limit:
                self.close_connection = True
                raise AppError(413, "BODY_TOO_LARGE", "Yêu cầu vượt quá 16 KiB.")
            self.connection.settimeout(10)
            try:
                raw = self.rfile.read(length)
                if len(raw) != length:
                    raise OSError("incomplete request")
                return json.loads(raw.decode("utf-8"))
            except (OSError, UnicodeDecodeError, json.JSONDecodeError):
                raise bad_request("Nội dung cần là JSON hợp lệ.") from None

        def _rate_limit(self, request_id):
            address = self.client_address[0] if self.client_address else "unknown"
            current = time.monotonic()
            with clients_lock:
                expired = [key for key, value in clients.items() if value[1] <= current]
                for key in expired:
                    del clients[key]
                bucket = clients.get(address)
                if bucket is None:
                    if len(clients) >= 1000:
                        self._send(429, {
                            "error": {"code": "RATE_LIMITED", "message": "Quá nhiều yêu cầu. Vui lòng thử lại sau."},
                            "requestId": request_id,
                        }, request_id, {"Retry-After": "60"})
                        return False
                    bucket = [0, current + 60]
                    clients[address] = bucket
                if bucket[0] >= 30:
                    self._send(429, {
                        "error": {"code": "RATE_LIMITED", "message": "Quá nhiều yêu cầu. Vui lòng thử lại sau."},
                        "requestId": request_id,
                    }, request_id, {"Retry-After": "60"})
                    return False
                bucket[0] += 1
            return True

        def do_GET(self):
            self._handle()

        def do_POST(self):
            self._handle()

        def do_PUT(self):
            self._handle()

        def do_DELETE(self):
            self._handle()

        def _handle(self):
            request_id = str(uuid.uuid4())
            try:
                if "Origin" in self.headers:
                    raise AppError(403, "ORIGIN_NOT_ALLOWED", "Gọi AI service qua server của ứng dụng.")
                if self.command == "GET" and self.path == "/health":
                    self._check_backend()
                    configured = bool(config.llm_api_key and config.llm_model)
                    return self._send(200, {
                        "status": "ok", "service": "luxstay-ai-service", "aiConfigured": configured,
                        "capabilities": {
                            "naturalLanguage": configured, "structuredSearch": True, "comparison": True,
                            "faq": True, "staff": True, "reports": True,
                        },
                    }, request_id)
                if not self._authorized():
                    raise AppError(401, "UNAUTHORIZED", "Cần mã truy cập AI service hợp lệ.")
                self._check_backend()
                if self.command != "POST" or self.path not in ROUTES:
                    raise AppError(404, "NOT_FOUND", "Không tìm thấy API.")
                if not self._rate_limit(request_id):
                    return
                if self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
                    raise AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Cần Content-Type: application/json.")
                if not slots.acquire(blocking=False):
                    raise AppError(503, "SERVICE_BUSY", "Dịch vụ đang bận. Vui lòng thử lại sau.")
                try:
                    body = self._read_json()
                    access_token = self.headers.get("x-hotel-access-token")
                    if self.path == "/v1/chat":
                        result = assistant.chat(body, access_token)
                    elif self.path == "/v1/search":
                        only_keys(body, ("filters",))
                        if "filters" not in body or body["filters"] is None:
                            raise bad_request("Thiếu filters.")
                        result = assistant.search(body["filters"])
                    elif self.path == "/v1/compare":
                        only_keys(body, ("filters", "roomTypeIds", "preference"))
                        result = assistant.compare(body)
                    elif self.path == "/v1/staff":
                        only_keys(body, ("hotelId", "date", "task"))
                        result = assistant.staff(body, access_token)
                    elif self.path == "/v1/reports":
                        only_keys(body, ("hotelId", "metric", "period", "from", "to", "compareFrom",
                                         "compareTo", "groupBy"))
                        result = assistant.report(body, access_token)
                    else:
                        only_keys(body, ("topic",))
                        entry = faq(body.get("topic"))
                        if not entry:
                            raise bad_request("topic phải là booking, payment, cancellation, offline hoặc policies.")
                        result = {"kind": "faq", "answer": entry["answer"], "sources": entry["sources"]}
                finally:
                    slots.release()
                self._send(200, {**result, "requestId": request_id}, request_id)
            except Exception as error:
                known = isinstance(error, AppError)
                if not known:
                    log.error(json.dumps({"requestId": request_id, "code": "INTERNAL_ERROR"}))
                if not self.wfile.closed:
                    try:
                        self._send(
                            error.status if known else 500,
                            {"error": {
                                "code": error.code if known else "INTERNAL_ERROR",
                                "message": str(error) if known else "Dịch vụ gặp lỗi nội bộ.",
                            }, "requestId": request_id},
                            request_id,
                        )
                    except (BrokenPipeError, ConnectionResetError, OSError):
                        pass

    server = ServiceHTTPServer((config.host, config.port), Handler)
    server.daemon_threads = True
    return server
