import http.client
import json
import urllib.error
import urllib.request

from .errors import AppError


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        raise urllib.error.URLError("redirects are disabled")


_OPENER = urllib.request.build_opener(_NoRedirect)


def request_json(url, options=None, *, timeout_ms, label, limit=1_048_576, preserve_auth=False):
    options = options or {}
    headers = options.get("headers") or {}
    body = options.get("body")
    if isinstance(body, str):
        body = body.encode("utf-8")
    request = urllib.request.Request(
        str(url), data=body, headers=headers, method=options.get("method", "GET")
    )
    try:
        try:
            response = _OPENER.open(request, timeout=timeout_ms / 1000)
        except urllib.error.HTTPError as error:
            try:
                if preserve_auth and error.code in (401, 403):
                    raise AppError(
                        error.code, "SESSION_EXPIRED" if error.code == 401 else "FORBIDDEN",
                        "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." if error.code == 401
                        else "Tài khoản không có quyền đọc dữ liệu này.",
                    ) from None
                raise AppError(503 if error.code == 429 else 502, label + "_UNAVAILABLE",
                               "Không thể lấy phản hồi từ " + label + ".") from None
            finally:
                error.close()
        with response:
            payload = response.read(limit + 1)
            if len(payload) > limit:
                raise ValueError("response too large")
            return json.loads(payload.decode("utf-8"))
    except AppError:
        raise
    except (TimeoutError, urllib.error.URLError, http.client.HTTPException, OSError) as error:
        if isinstance(error, TimeoutError) or isinstance(getattr(error, "reason", None), TimeoutError):
            raise AppError(504, label + "_TIMEOUT", label + " phản hồi quá chậm.") from None
        raise AppError(502, label + "_INVALID_RESPONSE",
                       label + " không khả dụng hoặc phản hồi không hợp lệ.") from None
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
        raise AppError(502, label + "_INVALID_RESPONSE",
                       label + " không khả dụng hoặc phản hồi không hợp lệ.") from None
