from datetime import date as Date

from .errors import bad_request
from .validation import FILTER_KEYS, date, filters, only_keys, text

STAFF_TASKS = ("summary", "arrivals", "departures", "inhouse", "pending")
_MISSING = object()


def positive_id(value, name="hotelId"):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1 or value > 9_007_199_254_740_991:
        raise bad_request(name + " không hợp lệ.")
    return value


def comparison_request(value=_MISSING):
    if value is _MISSING:
        value = {}
    only_keys(value, ("roomTypeIds", "preference"), "comparison")
    ids = value.get("roomTypeIds")
    if ids is None:
        ids = []
    if not isinstance(ids, list) or len(ids) > 3:
        raise bad_request("Chọn tối đa 3 loại phòng để so sánh.")
    room_type_ids = list(dict.fromkeys(positive_id(item, "roomTypeId") for item in ids))
    preference = value.get("preference")
    if preference is None:
        preference = "price"
    if preference not in ("price", "capacity"):
        raise bad_request("preference phải là price hoặc capacity.")
    return {"roomTypeIds": room_type_ids, "preference": preference}


def staff_request(value=_MISSING):
    if value is _MISSING:
        value = {}
    only_keys(value, ("hotelId", "date", "task"), "staff")
    task = value.get("task")
    if task is None:
        task = "summary"
    if task not in STAFF_TASKS:
        raise bad_request("Tác vụ lễ tân không được hỗ trợ.")
    result = {"task": task}
    if value.get("hotelId") is not None:
        result["hotelId"] = positive_id(value["hotelId"])
    if value.get("date") is not None:
        result["date"] = date(value["date"], "date")
    return result


def report_request(value=_MISSING):
    if value is _MISSING:
        value = {}
    keys = ("hotelId", "metric", "period", "from", "to", "compareFrom", "compareTo", "groupBy")
    only_keys(value, keys, "report")
    result = {
        "metric": value.get("metric") if value.get("metric") is not None else "occupancy",
        "groupBy": value.get("groupBy") if value.get("groupBy") is not None else "MONTH",
        "period": value.get("period") if value.get("period") is not None else "this_month",
    }
    if result["metric"] not in ("occupancy", "revenue", "overview"):
        raise bad_request("Chỉ hỗ trợ công suất, doanh thu tổng hợp và tổng quan.")
    if result["groupBy"] not in ("MONTH", "QUARTER", "YEAR"):
        raise bad_request("groupBy không hợp lệ.")
    if result["period"] not in ("today", "this_month"):
        raise bad_request("period không hợp lệ.")
    if value.get("hotelId") is not None:
        result["hotelId"] = positive_id(value["hotelId"])
    for key in ("from", "to", "compareFrom", "compareTo"):
        if value.get(key) is not None:
            result[key] = date(value[key], key)
    for start, end in (("from", "to"), ("compareFrom", "compareTo")):
        if result.get(start) and result.get(end):
            days = (Date.fromisoformat(result[end]) - Date.fromisoformat(result[start])).days
            if days <= 0 or days > 365:
                raise bad_request("Khoảng báo cáo phải từ 2 đến 366 ngày (bao gồm ngày đầu/cuối).")
    return result


def booking_context(value=_MISSING):
    if value is _MISSING or value is None:
        return None
    only_keys(
        value,
        ("id", "code", "hotelId", "hotelName", "roomTypeName", "checkIn", "checkOut", "guestCount", "status", "totalPrice", "address"),
        "booking",
    )
    result = {}
    if value.get("id") is not None:
        result["id"] = positive_id(value["id"], "booking.id")
    if value.get("hotelId") is not None:
        result["hotelId"] = positive_id(value["hotelId"], "booking.hotelId")
    for key, limit in (("code", 64), ("hotelName", 200), ("roomTypeName", 200), ("status", 40), ("address", 300)):
        if value.get(key) is not None and str(value[key]).strip():
            result[key] = text(str(value[key]), f"booking.{key}", limit)
    for key in ("checkIn", "checkOut"):
        if value.get(key) is not None:
            result[key] = date(value[key], f"booking.{key}")
    if value.get("guestCount") is not None:
        result["guestCount"] = positive_id(value["guestCount"], "booking.guestCount")
    if value.get("totalPrice") is not None:
        tp = value["totalPrice"]
        if isinstance(tp, bool) or not isinstance(tp, (int, float)) or tp < 0:
            raise bad_request("booking.totalPrice không hợp lệ.")
        result["totalPrice"] = int(tp)
    return result


def read_context(value=_MISSING, timezone="Asia/Bangkok", now=None):
    if value is _MISSING:
        value = {}
    only_keys(value, (*FILTER_KEYS, "choices", "comparison", "staff", "report", "booking"), "context")
    result = filters({key: item for key, item in value.items() if key in FILTER_KEYS}, timezone, now)
    if "choices" in value:
        choices = value["choices"]
        if not isinstance(choices, list) or len(choices) > 3:
            raise bad_request("context.choices không hợp lệ.")
        result["choices"] = []
        for item in choices:
            only_keys(item, ("roomTypeId", "name", "hotelName"), "choice")
            result["choices"].append({
                "roomTypeId": positive_id(item.get("roomTypeId"), "roomTypeId"),
                "name": text(item.get("name"), "name", 200),
                "hotelName": text(item.get("hotelName"), "hotelName", 200),
            })
    if "comparison" in value:
        result["comparison"] = comparison_request(value["comparison"])
    if "staff" in value:
        result["staff"] = staff_request(value["staff"])
    if "report" in value:
        result["report"] = report_request(value["report"])
    if "booking" in value and value["booking"] is not None:
        result["booking"] = booking_context(value["booking"])
    return result


def search_context(context):
    return {key: value for key, value in context.items() if key in FILTER_KEYS}
