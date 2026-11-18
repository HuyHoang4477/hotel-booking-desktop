from dataclasses import dataclass
from urllib.parse import urlsplit, urlunsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from .errors import AppError


@dataclass(frozen=True)
class Config:
    host: str
    token: str
    timezone: str
    port: int
    hotel_base_url: str
    llm_base_url: str
    llm_api_key: str
    llm_model: str
    llm_timeout_ms: int
    hotel_timeout_ms: int
    body_limit: int = 16384


def _integer(value, fallback, minimum, maximum, name):
    if value in (None, ""):
        return fallback
    try:
        number = int(value)
    except (ValueError, TypeError):
        raise ValueError(name + " không hợp lệ.") from None
    if str(number) != str(value).strip() or not minimum <= number <= maximum:
        raise ValueError(name + " không hợp lệ.")
    return number


def _base_url(value, name):
    try:
        parsed = urlsplit(value)
        hostname = (parsed.hostname or "").lower()
        port = parsed.port
    except ValueError:
        raise ValueError(name + " không hợp lệ.") from None
    loopback = hostname in ("localhost", "127.0.0.1", "::1")
    if (parsed.scheme not in ("http", "https") or not hostname or parsed.username or parsed.password or
            parsed.query or parsed.fragment or (parsed.scheme == "http" and not loopback)):
        raise ValueError(name + " phải dùng HTTPS (HTTP chỉ cho loopback), không chứa thông tin đăng nhập/query/hash.")
    netloc = f"[{hostname}]" if ":" in hostname else hostname
    if port is not None:
        netloc += f":{port}"
    return urlunsplit((parsed.scheme, netloc, parsed.path.rstrip("/"), "", ""))


def load_config(env=None):
    import os
    env = os.environ if env is None else env
    host = env.get("AI_HOST") or "127.0.0.1"
    token = env.get("AI_SERVICE_TOKEN") or ""
    if token and len(token) < 32:
        raise ValueError("AI_SERVICE_TOKEN cần ít nhất 32 ký tự.")
    if host not in ("127.0.0.1", "::1", "localhost") and not token:
        raise ValueError("Cần AI_SERVICE_TOKEN khi mở dịch vụ ra ngoài loopback.")
    timezone = env.get("AI_TIMEZONE") or "Asia/Bangkok"
    try:
        ZoneInfo(timezone)
    except ZoneInfoNotFoundError:
        raise ValueError("AI_TIMEZONE không hợp lệ.") from None
    key = env.get("LLM_API_KEY") or ""
    model = env.get("LLM_MODEL") or ""
    if bool(key) != bool(model):
        raise ValueError("Cần cấu hình đồng thời LLM_API_KEY và LLM_MODEL.")
    return Config(
        host=host, token=token, timezone=timezone,
        port=_integer(env.get("AI_PORT"), 8091, 1, 65535, "AI_PORT"),
        hotel_base_url=_base_url(env.get("HOTEL_API_URL") or "http://localhost:8080", "HOTEL_API_URL"),
        llm_base_url=_base_url(env.get("LLM_BASE_URL") or "https://api.openai.com/v1", "LLM_BASE_URL"),
        llm_api_key=key, llm_model=model,
        llm_timeout_ms=_integer(env.get("LLM_TIMEOUT_MS"), 20000, 100, 60000, "LLM_TIMEOUT_MS"),
        hotel_timeout_ms=_integer(env.get("HOTEL_TIMEOUT_MS"), 10000, 100, 30000, "HOTEL_TIMEOUT_MS"),
    )


def assert_model_configured(config):
    if not config.llm_api_key or not config.llm_model:
        raise AppError(503, "AI_NOT_CONFIGURED",
                       "Chưa cấu hình LLM_API_KEY và LLM_MODEL. Có thể dùng /v1/search với bộ lọc hoặc /v1/faq.")
