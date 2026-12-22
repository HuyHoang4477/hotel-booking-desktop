export const HOTEL_TIME_ZONE = "Asia/Ho_Chi_Minh";

const isoDateFormatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: HOTEL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});

const dateTimeFormatter = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: HOTEL_TIME_ZONE,
});

const dateOnlyFormatter = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeZone: HOTEL_TIME_ZONE,
});

const fullDateFormatter = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: HOTEL_TIME_ZONE,
});

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoParts(value: string): [number, number, number] | null {
    const match = ISO_DATE_RE.exec(value.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const probe = new Date(Date.UTC(year, month - 1, day));
    if (
        probe.getUTCFullYear() !== year ||
        probe.getUTCMonth() !== month - 1 ||
        probe.getUTCDate() !== day
    ) {
        return null;
    }
    return [year, month, day];
}

export function isValidIsoDate(value: string | null | undefined): value is string {
    return typeof value === "string" && parseIsoParts(value) !== null;
}

export function getHotelToday(now: Date = new Date()): string {
    return isoDateFormatter.format(now);
}

export function addHotelDays(isoDate: string, days: number): string {
    const parts = parseIsoParts(isoDate);
    if (!parts || !Number.isFinite(days)) return "";
    const [year, month, day] = parts;
    const utc = new Date(Date.UTC(year, month - 1, day + Math.trunc(days)));
    return utc.toISOString().slice(0, 10);
}

export function subtractHotelYears(isoDate: string, years: number): string {
    const parts = parseIsoParts(isoDate);
    if (!parts || !Number.isFinite(years)) return "";
    const [year, month, day] = parts;
    const targetYear = year - Math.trunc(years);
    const maxDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
    const clampedDay = Math.min(day, maxDay);
    const utc = new Date(Date.UTC(targetYear, month - 1, clampedDay));
    return utc.toISOString().slice(0, 10);
}

export function diffHotelNights(checkIn: string, checkOut: string): number {
    const start = parseIsoParts(checkIn);
    const end = parseIsoParts(checkOut);
    if (!start || !end) return 0;
    const startMs = Date.UTC(start[0], start[1] - 1, start[2]);
    const endMs = Date.UTC(end[0], end[1] - 1, end[2]);
    const diff = Math.round((endMs - startMs) / 86_400_000);
    return diff > 0 ? diff : 0;
}

/** Returns 0 (Sunday) through 6 (Saturday) for an ISO calendar date. */
export function getHotelWeekday(isoDate: string): number {
    const parts = parseIsoParts(isoDate);
    if (!parts) return 0;
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
}

export function formatIsoDateVi(isoDate: string | null | undefined): string {
    if (!isoDate) return "—";
    const parts = parseIsoParts(isoDate);
    if (!parts) return isoDate;
    const [year, month, day] = parts;
    return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

export function formatDayMonth(isoDate: string): string {
    const parts = parseIsoParts(isoDate);
    if (!parts) return isoDate;
    return `${parts[2]}/${parts[1]}`;
}

export function formatDateTimeVi(value: string | number | Date | null | undefined): string {
    if (value == null || value === "") return "—";
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return dateTimeFormatter.format(date);
}

export function formatDateVi(value: string | number | Date | null | undefined): string {
    if (value == null || value === "") return "—";
    if (typeof value === "string" && isValidIsoDate(value)) {
        return formatIsoDateVi(value);
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return dateOnlyFormatter.format(date);
}

export function formatFullTodayVi(now: Date = new Date()): string {
    return fullDateFormatter.format(now);
}
