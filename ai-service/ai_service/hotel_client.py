import re
from datetime import date as Date
from urllib.parse import urlencode

from .errors import AppError
from .http_client import request_json


def _invalid():
    raise AppError(502, "HOTEL_INVALID_RESPONSE", "Dữ liệu khách sạn không hợp lệ.")


def _id(value):
    return isinstance(value, int) and not isinstance(value, bool) and value > 0 and value <= 9_007_199_254_740_991


def _count(value):
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0 and value <= 9_007_199_254_740_991


def _valid_date(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return False
    try:
        Date.fromisoformat(value)
        return True
    except ValueError:
        return False


def _money(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, str)) or value == "":
        _invalid()
    try:
        amount = float(value)
    except (ValueError, TypeError):
        _invalid()
    if not amount.is_integer() or amount < 0 or amount > 1_000_000_000_000:
        _invalid()
    return int(amount)


class HotelClient:
    def __init__(self, config):
        self.config = config

    def _get(self, path, query=None, access_token=None):
        url = self.config.hotel_base_url + path
        if query:
            url += "?" + urlencode({key: value for key, value in query.items() if value is not None})
        headers = {"Accept": "application/json"}
        if access_token:
            headers["Authorization"] = "Bearer " + access_token
        result = request_json(
            url, {"method": "GET", "headers": headers}, timeout_ms=self.config.hotel_timeout_ms,
            label="HOTEL", preserve_auth=bool(access_token),
        )
        if isinstance(result, list) and len(result) > 5000:
            _invalid()
        return result

    @staticmethod
    def _list(result):
        if not isinstance(result, list):
            _invalid()
        return result

    @staticmethod
    def _token(value):
        if not isinstance(value, str) or not 1 <= len(value) <= 8192 or "\r" in value or "\n" in value:
            raise AppError(401, "AUTH_REQUIRED", "Vui lòng đăng nhập để sử dụng tính năng này.")
        return value

    def session(self, access_token):
        row = self._get("/api/auth/me", access_token=self._token(access_token))
        if (not isinstance(row, dict) or not _id(row.get("userId")) or
                row.get("role") not in ("ROLE_GUEST", "ROLE_STAFF", "ROLE_ADMIN") or
                (row.get("assignedHotelId") is not None and not _id(row["assignedHotelId"]))):
            _invalid()
        return {"userId": row["userId"], "role": row["role"], "assignedHotelId": row.get("assignedHotelId")}

    def bookings(self, hotel_id, access_token):
        rows = self._list(self._get("/api/admin/bookings", {"hotelId": hotel_id}, self._token(access_token)))
        result = []
        statuses = ("PENDING_PAYMENT", "CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "CANCELLED", "EXPIRED")
        for row in rows:
            if (not isinstance(row, dict) or not _id(row.get("id")) or
                    not isinstance(row.get("code"), str) or not isinstance(row.get("roomTypeName"), str) or
                    not isinstance(row.get("hotelName"), str) or not _valid_date(row.get("checkIn")) or
                    not _valid_date(row.get("checkOut")) or row.get("status") not in statuses or
                    not _id(row.get("guestCount"))):
                _invalid()
            result.append({key: row[key] for key in (
                "id", "code", "roomTypeName", "hotelName", "checkIn", "checkOut", "guestCount", "status",
            )})
        return result

    def occupancy(self, input_value, access_token):
        row = self._get("/api/reports/occupancy", input_value, self._token(access_token))
        if (not isinstance(row, dict) or not _id(row.get("hotelId")) or
                row.get("hotelId") != input_value["hotelId"] or
                not isinstance(row.get("hotelName"), str) or row.get("from") != input_value["from"] or
                row.get("to") != input_value["to"] or row.get("groupBy") != input_value["groupBy"] or
                not isinstance(row.get("periods"), list)):
            _invalid()
        labels, periods = set(), []
        for period in row["periods"]:
            rate = period["occupancyRatePercent"] if isinstance(period, dict) and "occupancyRatePercent" in period else (
                period.get("occupancyRate") if isinstance(period, dict) else None
            )
            if (not isinstance(period, dict) or not isinstance(period.get("periodLabel"), str) or
                    period["periodLabel"] in labels or not _count(period.get("totalRoomNights")) or
                    not _count(period.get("bookedRoomNights")) or
                    period["bookedRoomNights"] > period["totalRoomNights"] or
                    isinstance(rate, bool) or
                    not isinstance(rate, (float, int)) or
                    not 0 <= rate <= 100):
                _invalid()
            expected = (period["bookedRoomNights"] * 100 / period["totalRoomNights"]
                        if period["totalRoomNights"] else 0)
            if abs(expected - rate) > 0.011:
                _invalid()
            labels.add(period["periodLabel"])
            periods.append({
                "periodLabel": period["periodLabel"],
                "totalRoomNights": period["totalRoomNights"],
                "bookedRoomNights": period["bookedRoomNights"],
                "occupancyRate": rate,
            })
        return {key: row[key] for key in ("hotelId", "hotelName", "from", "to", "groupBy")} | {"periods": periods}

    def summary(self, access_token):
        row = self._get("/api/admin/dashboard/summary", access_token=self._token(access_token))
        keys = ("totalBookingsToday", "totalBookingsAll", "confirmedBookingsToday", "pendingBookingsToday",
                "totalHotels", "totalRooms", "totalUsers")
        if not isinstance(row, dict) or any(not _count(row.get(key)) for key in keys):
            _invalid()
        result = {key: row[key] for key in keys}
        result["revenueToday"] = _money(row.get("revenueToday"))
        result["revenueThisMonth"] = _money(row.get("revenueThisMonth"))
        return result

    def room_types(self):
        result = []
        for row in self._list(self._get("/api/room-types")):
            if (not isinstance(row, dict) or not _id(row.get("id")) or not _id(row.get("hotelId")) or
                    not isinstance(row.get("name"), str) or not isinstance(row.get("hotelName"), str) or
                    not _id(row.get("maxOccupancy")) or not _id(row.get("standardOccupancy")) or
                    (row.get("description") is not None and not isinstance(row.get("description"), str))):
                _invalid()
            result.append({
                "id": row["id"], "hotelId": row["hotelId"], "name": row["name"], "hotelName": row["hotelName"],
                "description": row.get("description") or "", "maxOccupancy": row["maxOccupancy"],
                "standardOccupancy": row["standardOccupancy"], "basePricePerNight": _money(row.get("basePricePerNight")),
            })
        return result

    def hotels(self):
        result = []
        for row in self._list(self._get("/api/hotels")):
            if (not isinstance(row, dict) or not _id(row.get("id")) or
                    not isinstance(row.get("name"), str) or not isinstance(row.get("address"), str) or
                    not isinstance(row.get("active"), bool)):
                _invalid()
            item = {key: row[key] for key in ("id", "name", "address", "active")}
            if isinstance(row.get("averageRating"), (int, float)) and not isinstance(row.get("averageRating"), bool):
                item["averageRating"] = float(row["averageRating"])
            if _count(row.get("reviewCount")):
                item["reviewCount"] = row["reviewCount"]
            result.append(item)
        return result

    def availability(self, input_value):
        query = {key: input_value.get(key) for key in ("checkIn", "checkOut", "guests", "rooms", "hotelId")}
        result = []
        for row in self._list(self._get("/api/availability/search", query)):
            if (not isinstance(row, dict) or not _id(row.get("hotelId")) or not _id(row.get("roomTypeId")) or
                    not isinstance(row.get("hotelName"), str) or not isinstance(row.get("roomTypeName"), str) or
                    not _count(row.get("availableRooms")) or not _id(row.get("maxOccupancy")) or
                    not _id(row.get("standardOccupancy")) or not _id(row.get("nights"))):
                _invalid()
            result.append({
                "hotelId": row["hotelId"], "hotelName": row["hotelName"], "roomTypeId": row["roomTypeId"],
                "roomTypeName": row["roomTypeName"], "standardOccupancy": row["standardOccupancy"],
                "maxOccupancy": row["maxOccupancy"], "availableRooms": row["availableRooms"], "nights": row["nights"],
                "pricePerNight": _money(row.get("pricePerNight")), "totalPrice": _money(row.get("totalPrice")),
            })
        return result


def create_hotel_client(config):
    return HotelClient(config)
