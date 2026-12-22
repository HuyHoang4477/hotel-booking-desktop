import type { HotelResponse } from "@/lib/api/types";

export interface DestinationOption {
    key: string;
    label: string;
    aliases: string[];
}

export const VIETNAM_DESTINATIONS: DestinationOption[] = [
    { key: "ha long", label: "Hạ Long", aliases: ["ha long", "halong", "quang ninh", "bai chay", "hon gai", "vinh ha long"] },
    { key: "hai phong", label: "Hải Phòng", aliases: ["hai phong", "haiphong", "hong bang", "ngo quyen", "cat ba", "do son"] },
    { key: "hoi an", label: "Hội An", aliases: ["hoi an", "hoian", "quang nam", "cam chau", "pho co"] },
    { key: "phu quoc", label: "Phú Quốc", aliases: ["phu quoc", "phuquoc", "kien giang", "duong to", "an thoi", "bai truong", "bai khem"] },
    { key: "nha trang", label: "Nha Trang", aliases: ["nha trang", "nhatrang", "khanh hoa", "vinh hoa", "loc tho"] },
    { key: "da nang", label: "Đà Nẵng", aliases: ["da nang", "danang", "ngu hanh son", "non nuoc", "truong sa"] },
    { key: "ha noi", label: "Hà Nội", aliases: ["ha noi", "hanoi", "hoan kiem", "thu do"] },
    { key: "ho chi minh", label: "TP. Hồ Chí Minh", aliases: ["ho chi minh", "hochiminh", "hcm", "tphcm", "sai gon", "saigon", "quan 1", "ben nghe"] },
    { key: "sa pa", label: "Sa Pa", aliases: ["sa pa", "sapa", "lao cai", "fansipan"] },
    { key: "da lat", label: "Đà Lạt", aliases: ["da lat", "dalat", "lam dong", "xuan huong"] },
    { key: "vung tau", label: "Vũng Tàu", aliases: ["vung tau", "vungtau", "ba ria", "bai sau"] },
    { key: "hue", label: "Huế", aliases: ["hue", "thua thien hue", "thanh pho hue"] },
    { key: "quy nhon", label: "Quy Nhơn", aliases: ["quy nhon", "quynhon", "binh dinh"] },
    { key: "phan thiet", label: "Phan Thiết", aliases: ["phan thiet", "phanthiet", "mui ne", "muine", "binh thuan"] },
    { key: "ninh binh", label: "Ninh Bình", aliases: ["ninh binh", "ninhbinh", "trang an", "tam coc"] },
    { key: "can tho", label: "Cần Thơ", aliases: ["can tho", "cantho", "ninh kieu"] },
];

export const PRICE_BUCKETS = [
    { id: "under-1.5m", label: "Dưới 1,5 triệu", min: "", max: "1500000" },
    { id: "1.5m-3m", label: "1,5 – 3 triệu", min: "1500000", max: "3000000" },
    { id: "3m-5m", label: "3 – 5 triệu", min: "3000000", max: "5000000" },
    { id: "over-5m", label: "Trên 5 triệu", min: "5000000", max: "" },
] as const;

export function normalizeVi(value: string | null | undefined): string {
    if (!value) return "";
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[đĐ]/g, "d")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

/** Matches alias on whole-word boundaries so "thoi an" never matches "hoi an" and "quan 10" never matches "quan 1". */
function hasWordPhrase(normalizedHay: string, normalizedPhrase: string): boolean {
    if (!normalizedHay || !normalizedPhrase) return false;
    return ` ${normalizedHay} `.includes(` ${normalizedPhrase} `);
}

function matchesAlias(hay: string, compactHay: string, alias: string): boolean {
    if (hasWordPhrase(hay, alias)) return true;
    // Allow spaceless aliases (e.g. "danang", "hoian") only when alias has no space and is >= 5 chars
    if (!alias.includes(" ") && alias.length >= 5) {
        return hasWordPhrase(hay, alias) || compactHay.includes(alias);
    }
    return false;
}

export function detectDestination(hotel: Pick<HotelResponse, "name" | "address">): DestinationOption | null {
    const hay = normalizeVi(`${hotel.name ?? ""} ${hotel.address ?? ""}`);
    const compact = hay.replace(/\s+/g, "");
    for (const dest of VIETNAM_DESTINATIONS) {
        if (dest.aliases.some((alias) => matchesAlias(hay, compact, alias))) {
            return dest;
        }
    }
    return null;
}

export function resolveDestinationAliases(rawQuery: string): string[] {
    const norm = normalizeVi(rawQuery);
    if (!norm) return [];
    const compact = norm.replace(/\s+/g, "");
    for (const dest of VIETNAM_DESTINATIONS) {
        if (
            dest.key === norm ||
            normalizeVi(dest.label) === norm ||
            dest.aliases.some((a) => a === norm || (!a.includes(" ") && a === compact)) ||
            dest.aliases.some((a) => matchesAlias(norm, compact, a))
        ) {
            return dest.aliases;
        }
    }
    return [norm];
}

export function matchesLocationQuery(
    hotel: Pick<HotelResponse, "name" | "address">,
    rawQuery: string,
): boolean {
    const norm = normalizeVi(rawQuery);
    if (!norm) return true;
    const hay = normalizeVi(`${hotel.name ?? ""} ${hotel.address ?? ""}`);
    const compactHay = hay.replace(/\s+/g, "");
    const compactQuery = norm.replace(/\s+/g, "");

    if (hay.includes(norm) || (compactQuery.length >= 4 && compactHay.includes(compactQuery))) {
        return true;
    }

    const aliases = resolveDestinationAliases(norm);
    if (aliases.some((alias) => matchesAlias(hay, compactHay, alias))) {
        return true;
    }

    const tokens = norm.split(" ").filter(Boolean);
    return tokens.length > 0 && tokens.every((tok) => hay.includes(tok));
}

export function buildDestinationCounts(hotels: HotelResponse[]) {
    const map = new Map<string, { option: DestinationOption; count: number }>();
    for (const h of hotels) {
        if (!h.active) continue;
        const dest = detectDestination(h);
        if (!dest) continue;
        const prev = map.get(dest.key);
        if (prev) prev.count += 1;
        else map.set(dest.key, { option: dest, count: 1 });
    }
    return Array.from(map.values()).sort(
        (a, b) => b.count - a.count || a.option.label.localeCompare(b.option.label, "vi")
    );
}
