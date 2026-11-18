import re
import unicodedata
from datetime import date as Date, datetime, timezone
from zoneinfo import ZoneInfo

from .errors import bad_request

FILTER_KEYS = (
    "location", "hotelId", "checkIn", "checkOut", "guests", "rooms",
    "maxPricePerNight", "maxTotalPrice",
)
_MISSING = object()


def object_value(value, name="body"):
    if not isinstance(value, dict):
        raise bad_request(name + " phải là object.")
    return value


def only_keys(value, keys, name="body"):
    object_value(value, name)
    if any(key not in keys for key in value):
        raise bad_request(name + " chứa trường không được hỗ trợ.")


def text(value, name, maximum=200):
    if not isinstance(value, str) or not value.strip() or len(value) > maximum:
        raise bad_request(name + " không hợp lệ.")
    return value.strip()


def today_in(timezone, now=None):
    return (now or datetime.now(ZoneInfo(timezone))).astimezone(ZoneInfo(timezone)).date().isoformat()


def iso_timestamp(value):
    return value.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def date(value, name):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise bad_request(name + " cần định dạng YYYY-MM-DD.")
    try:
        Date.fromisoformat(value)
    except ValueError:
        raise bad_request(name + " không hợp lệ.") from None
    return value


def filters(value=_MISSING, timezone="Asia/Bangkok", now=None):
    if value is _MISSING:
        value = {}
    only_keys(value, FILTER_KEYS, "filters")
    result = {}
    for key, item in value.items():
        if item is None:
            continue
        if key == "location":
            result[key] = text(item, key, 120)
        elif key in ("checkIn", "checkOut"):
            result[key] = date(item, key)
        elif key in ("hotelId", "guests", "rooms"):
            maximum = {"hotelId": 9_007_199_254_740_991, "guests": 30, "rooms": 10}[key]
            if isinstance(item, bool) or not isinstance(item, int) or not 1 <= item <= maximum:
                raise bad_request(f"{key} cần là số nguyên từ 1 đến {maximum}.")
            result[key] = item
        else:
            if isinstance(item, bool) or not isinstance(item, int) or not 0 <= item <= 1_000_000_000_000:
                raise bad_request(key + " cần là số tiền VND nguyên không âm.")
            result[key] = item
    if result.get("checkIn") and result["checkIn"] < today_in(timezone, now):
        raise bad_request("Ngày nhận phòng không được ở quá khứ.")
    if result.get("checkIn") and result.get("checkOut"):
        nights = (Date.fromisoformat(result["checkOut"]) - Date.fromisoformat(result["checkIn"])).days
        if nights <= 0 or nights > 365:
            raise bad_request("Ngày trả phải sau ngày nhận, tối đa 365 đêm.")
    return result


def normalize(value):
    value = unicodedata.normalize("NFD", value).replace("đ", "d").replace("Đ", "d")
    value = "".join(char for char in value if unicodedata.category(char) != "Mn")
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()
