"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, Suspense } from "react";
import { availabilityApi, hotelApi, roomTypeApi } from "@/lib/api/endpoints";
import type { AvailabilitySearchResponse, HotelResponse, RoomTypeResponse } from "@/lib/api/types";
import { addHotelDays, diffHotelNights, getHotelToday, isValidIsoDate } from "@/lib/date";
import { RoomTypeCard } from "@/components/RoomTypeCard";
import { SearchForm } from "@/components/SearchForm";
import { SkeletonCard, PageLoading } from "@/components/LoadingSpinner";
import {
    PRICE_BUCKETS,
    buildDestinationCounts,
    matchesLocationQuery,
    normalizeVi,
} from "@/lib/search/locations";

type SortKey = "recommended" | "price_asc" | "price_desc" | "capacity_desc" | "avail_desc";

const numberFormatter = new Intl.NumberFormat("vi-VN");

function formatVnd(value: string) {
    const n = Number(value);
    if (!Number.isFinite(n)) return value;
    return numberFormatter.format(n) + "₫";
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
    return Math.max(min, Math.min(max, Math.trunc(parsed)));
}

function sanitizePositivePrice(raw: string): string {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return "";
    return String(Math.trunc(n));
}

function SearchContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const location = searchParams.get("location") || "";
    const rawCheckIn = searchParams.get("checkIn") || "";
    const rawCheckOut = searchParams.get("checkOut") || "";
    const hasValidDates =
        isValidIsoDate(rawCheckIn) &&
        isValidIsoDate(rawCheckOut) &&
        diffHotelNights(rawCheckIn, rawCheckOut) > 0;
    const checkIn = hasValidDates ? rawCheckIn : "";
    const checkOut = hasValidDates ? rawCheckOut : "";
    const guests = clampInt(searchParams.get("guests"), 2, 1, 20);
    const rooms = clampInt(searchParams.get("rooms"), 1, 1, 10);
    const rawHotelId = searchParams.get("hotelId") || "";
    const hotelId = /^\d+$/.test(rawHotelId) && Number(rawHotelId) > 0 ? rawHotelId : undefined;

    const rawMinPrice = sanitizePositivePrice(searchParams.get("minPrice") || "");
    const rawMaxPrice = sanitizePositivePrice(searchParams.get("maxPrice") || "");
    const amenityIds = searchParams.get("amenityIds") || "";
    const sort = (searchParams.get("sort") as SortKey) || "recommended";

    // Edge-case guard: normalize inverted minPrice > maxPrice
    const [minPrice, maxPrice] = useMemo(() => {
        const minN = rawMinPrice ? Number(rawMinPrice) : null;
        const maxN = rawMaxPrice ? Number(rawMaxPrice) : null;
        if (minN !== null && maxN !== null && Number.isFinite(minN) && Number.isFinite(maxN) && minN > maxN) {
            return [String(maxN), String(minN)];
        }
        return [rawMinPrice, rawMaxPrice];
    }, [rawMinPrice, rawMaxPrice]);

    const [results, setResults] = useState<AvailabilitySearchResponse[]>([]);
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [hotelsLoaded, setHotelsLoaded] = useState(false);
    const [amenities, setAmenities] = useState<{ id: number; name: string }[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [searched, setSearched] = useState(false);
    const [previewRoom, setPreviewRoom] = useState<AvailabilitySearchResponse | null>(null);
    const [previewDetail, setPreviewDetail] = useState<RoomTypeResponse | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);

    // Client-side instant refinements
    const [nameQuery, setNameQuery] = useState("");
    const [familyOnly, setFamilyOnly] = useState(false);
    const [multiRoomOnly, setMultiRoomOnly] = useState(false);
    const [minDraft, setMinDraft] = useState(minPrice);
    const [maxDraft, setMaxDraft] = useState(maxPrice);

    useEffect(() => {
        setMinDraft(minPrice);
        setMaxDraft(maxPrice);
    }, [minPrice, maxPrice]);

    useEffect(() => {
        let active = true;
        Promise.all([hotelApi.list(), availabilityApi.amenities()])
            .then(([hList, aList]) => {
                if (!active) return;
                setHotels(hList.filter((h) => h.active));
                setAmenities(aList);
            })
            .catch(() => {})
            .finally(() => {
                if (active) setHotelsLoaded(true);
            });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        if (!checkIn || !checkOut) {
            setResults([]);
            setSearched(false);
            if (rawCheckIn || rawCheckOut) {
                setError("Ngày nhận phòng hoặc trả phòng không hợp lệ. Vui lòng chọn lại.");
            } else {
                setError("");
            }
            return;
        }

        let active = true;
        const search = async () => {
            setLoading(true);
            setError("");
            try {
                const data = await availabilityApi.search({
                    checkIn,
                    checkOut,
                    guests,
                    rooms,
                    hotelId: hotelId ? Number(hotelId) : undefined,
                    minPrice,
                    maxPrice,
                    amenityIds,
                });
                if (active) {
                    setResults(data);
                    setSearched(true);
                }
            } catch (err: unknown) {
                const message = err instanceof Error ? err.message : "Không thể tìm kiếm";
                if (active) {
                    setResults([]);
                    setSearched(false);
                    setError(message);
                }
            } finally {
                if (active) setLoading(false);
            }
        };

        void search();
        return () => {
            active = false;
        };
    }, [checkIn, checkOut, rawCheckIn, rawCheckOut, guests, rooms, hotelId, minPrice, maxPrice, amenityIds]);

    useEffect(() => {
        if (!previewRoom) {
            setPreviewDetail(null);
            setPreviewLoading(false);
            return;
        }
        let active = true;
        setPreviewDetail(null);
        setPreviewLoading(true);
        roomTypeApi.get(previewRoom.roomTypeId)
            .then((detail) => { if (active) setPreviewDetail(detail); })
            .catch(() => {})
            .finally(() => { if (active) setPreviewLoading(false); });
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setPreviewRoom(null);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => {
            active = false;
            window.removeEventListener("keydown", onKeyDown);
        };
    }, [previewRoom]);

    const hotelMap = useMemo(() => new Map(hotels.map((h) => [h.id, h])), [hotels]);
    const destinationCounts = useMemo(() => buildDestinationCounts(hotels), [hotels]);
    const selectedAmenityList = useMemo(() => amenityIds.split(",").filter(Boolean), [amenityIds]);

    const updateParams = (patch: Record<string, string | null>) => {
        const next = new URLSearchParams(searchParams.toString());
        for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === "") next.delete(k);
            else next.set(k, v);
        }
        router.replace(`/search?${next.toString()}`, { scroll: false });
    };

    const toggleAmenity = (id: string) => {
        const next = selectedAmenityList.includes(id)
            ? selectedAmenityList.filter((item) => item !== id)
            : [...selectedAmenityList, id];
        updateParams({ amenityIds: next.join(",") || null });
    };

    const filteredAndSorted = useMemo(() => {
        const normName = normalizeVi(nameQuery);
        const filtered = results.filter((room) => {
            const hotel = hotelMap.get(room.hotelId);
            if (location && !hotelId) {
                const target = hotel ?? { name: room.hotelName, address: "" };
                if (!matchesLocationQuery(target, location)) return false;
            }
            if (normName) {
                const hay = normalizeVi(`${room.hotelName} ${room.roomTypeName} ${hotel?.address ?? ""}`);
                if (!hay.includes(normName)) return false;
            }
            if (familyOnly && room.maxOccupancy < 4) return false;
            if (multiRoomOnly && room.availableRooms < 2) return false;
            return true;
        });

        const sorted = [...filtered];
        switch (sort) {
            case "price_asc":
                sorted.sort((a, b) => a.pricePerNight - b.pricePerNight);
                break;
            case "price_desc":
                sorted.sort((a, b) => b.pricePerNight - a.pricePerNight);
                break;
            case "capacity_desc":
                sorted.sort((a, b) => b.maxOccupancy - a.maxOccupancy || a.pricePerNight - b.pricePerNight);
                break;
            case "avail_desc":
                sorted.sort((a, b) => b.availableRooms - a.availableRooms || a.pricePerNight - b.pricePerNight);
                break;
            default:
                break;
        }
        return sorted;
    }, [results, hotelMap, location, hotelId, nameQuery, familyOnly, multiRoomOnly, sort]);

    const activePills: { label: string; onRemove: () => void }[] = [];
    if (location) {
        activePills.push({
            label: `Địa điểm: ${location}`,
            onRemove: () => updateParams({ location: null, hotelId: null }),
        });
    }
    if (minPrice || maxPrice) {
        const label =
            minPrice && maxPrice
                ? `Giá: ${formatVnd(minPrice)} – ${formatVnd(maxPrice)}`
                : minPrice
                    ? `Giá ≥ ${formatVnd(minPrice)}`
                    : `Giá ≤ ${formatVnd(maxPrice)}`;
        activePills.push({
            label,
            onRemove: () => updateParams({ minPrice: null, maxPrice: null }),
        });
    }
    for (const id of selectedAmenityList) {
        const found = amenities.find((a) => String(a.id) === id);
        if (found) activePills.push({ label: found.name, onRemove: () => toggleAmenity(id) });
    }
    if (nameQuery.trim()) {
        activePills.push({ label: `Từ khóa: "${nameQuery.trim()}"`, onRemove: () => setNameQuery("") });
    }
    if (familyOnly) {
        activePills.push({ label: "Phòng gia đình (≥ 4 khách)", onRemove: () => setFamilyOnly(false) });
    }
    if (multiRoomOnly) {
        activePills.push({ label: "Còn ≥ 2 phòng trống", onRemove: () => setMultiRoomOnly(false) });
    }

    const hasClientFilters = Boolean(nameQuery.trim() || familyOnly || multiRoomOnly);

    const clearAllFilters = () => {
        setNameQuery("");
        setFamilyOnly(false);
        setMultiRoomOnly(false);
        updateParams({ location: null, hotelId: null, minPrice: null, maxPrice: null, amenityIds: null, sort: null });
    };

    const shiftDates = (days: number) => {
        if (!checkIn || !checkOut) return;
        const nextIn = addHotelDays(checkIn, days);
        const nextOut = addHotelDays(checkOut, days);
        if (nextIn && nextOut) {
            updateParams({ checkIn: nextIn, checkOut: nextOut });
        }
    };

    const waitingForHotelMetadata = Boolean(location && !hotelId && !hotelsLoaded);
    const isBusy = loading || waitingForHotelMetadata;
    const shiftedIn = checkIn ? addHotelDays(checkIn, 1) : "";
    const shiftedOut = checkOut ? addHotelDays(checkOut, 1) : "";

    return (
        <div className="page-container py-8">
            <div className="mb-6">
                <h1 className="section-heading mb-4">Tìm phòng trống</h1>
                <SearchForm
                    defaultLocation={location}
                    defaultCheckIn={checkIn}
                    defaultCheckOut={checkOut}
                    defaultGuests={guests}
                    defaultRooms={rooms}
                    defaultHotelId={hotelId}
                    hotels={hotels}
                    filters={{ minPrice, maxPrice, amenityIds, sort }}
                />
            </div>

            {error && (
                <div role="alert" className="mb-6 rounded-xl border border-danger-500/20 bg-danger-50 px-5 py-4 text-sm text-danger-600">
                    {error}
                </div>
            )}

            {!checkIn || !checkOut ? (
                <div className="rounded-2xl border border-gray-100 bg-white py-16 text-center">
                    <p className="text-lg font-medium text-navy-900">Chọn điểm đến và ngày lưu trú để bắt đầu</p>
                    <p className="mt-1 text-sm text-gray-500">Hoặc chọn nhanh một điểm đến nổi bật bên dưới:</p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                        {destinationCounts.slice(0, 8).map((d) => (
                            <button
                                key={d.option.key}
                                type="button"
                                onClick={() => {
                                    const todayStr = getHotelToday();
                                    updateParams({
                                        location: d.option.label,
                                        checkIn: addHotelDays(todayStr, 1),
                                        checkOut: addHotelDays(todayStr, 2),
                                        guests: "2",
                                        rooms: "1",
                                    });
                                }}
                                className="rounded-full border border-[#d6e2cd] bg-[#f5f9f0] px-4 py-1.5 text-xs font-medium text-[#315b49] hover:border-[#315b49] hover:bg-[#e6f0de]"
                            >
                                {d.option.label} ({d.count})
                            </button>
                        ))}
                    </div>
                </div>
            ) : (
                <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-12">
                    {/* Left Filter Sidebar */}
                    <aside className="md:sticky md:top-4 md:col-span-4 lg:col-span-3">
                        <div className="card-static flex flex-col md:max-h-[calc(100vh-2rem)]">
                            <div className="flex shrink-0 items-center justify-between border-b border-gray-100 px-5 py-3.5">
                                <h2 className="text-sm font-semibold uppercase tracking-wider text-navy-900">Bộ lọc</h2>
                                {activePills.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={clearAllFilters}
                                        className="text-xs font-medium text-[#315b49] hover:underline"
                                    >
                                        Xóa tất cả
                                    </button>
                                )}
                            </div>

                            <div className="space-y-4 overflow-y-auto p-5">
                                <div>
                                    <label htmlFor="search-name-filter" className="label text-xs text-gray-600">
                                        Tìm tên khách sạn / hạng phòng
                                    </label>
                                    <input
                                        id="search-name-filter"
                                        type="text"
                                        value={nameQuery}
                                        onChange={(e) => setNameQuery(e.target.value)}
                                        placeholder="VD: Novotel, Suite, Ocean..."
                                        className="input text-sm"
                                    />
                                </div>

                                <div>
                                    <p className="label text-xs text-gray-600">Điểm đến</p>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Lọc theo điểm đến">
                                        <button
                                            type="button"
                                            aria-pressed={!location}
                                            onClick={() => updateParams({ location: null, hotelId: null })}
                                            className={`rounded-full border px-2.5 py-1 text-xs transition ${
                                                !location
                                                    ? "border-[#315b49] bg-[#315b49] text-white"
                                                    : "border-gray-200 bg-white text-gray-700 hover:border-[#315b49]"
                                            }`}
                                        >
                                            Tất cả
                                        </button>
                                        {destinationCounts.map((d) => {
                                            const isActive =
                                                normalizeVi(location) === normalizeVi(d.option.label) ||
                                                normalizeVi(location) === d.option.key;
                                            return (
                                                <button
                                                    type="button"
                                                    aria-pressed={isActive}
                                                    key={d.option.key}
                                                    onClick={() =>
                                                        updateParams({
                                                            location: isActive ? null : d.option.label,
                                                            hotelId: null,
                                                        })
                                                    }
                                                    className={`rounded-full border px-2.5 py-1 text-xs transition ${
                                                        isActive
                                                            ? "border-[#315b49] bg-[#315b49] text-white"
                                                            : "border-gray-200 bg-white text-gray-700 hover:border-[#315b49]"
                                                    }`}
                                                >
                                                    {d.option.label} ({d.count})
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="border-t border-gray-100 pt-4">
                                    <p className="label text-xs text-gray-600">Ngân sách / đêm (VND)</p>
                                    <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label="Khoảng giá phổ biến">
                                        {PRICE_BUCKETS.map((b) => {
                                            const isActive = minPrice === b.min && maxPrice === b.max;
                                            return (
                                                <button
                                                    key={b.id}
                                                    type="button"
                                                    aria-pressed={isActive}
                                                    onClick={() =>
                                                        updateParams({
                                                            minPrice: isActive ? null : b.min || null,
                                                            maxPrice: isActive ? null : b.max || null,
                                                        })
                                                    }
                                                    className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                                                        isActive
                                                            ? "border-[#315b49] bg-[#edf3e8] font-medium text-[#315b49]"
                                                            : "border-gray-200 bg-white text-gray-700 hover:border-[#315b49]"
                                                    }`}
                                                >
                                                    {b.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="mt-3 grid grid-cols-2 gap-2">
                                        <input
                                            type="number"
                                            aria-label="Giá tối thiểu mỗi đêm (VND)"
                                            min={0}
                                            step={100000}
                                            value={minDraft}
                                            onChange={(e) => setMinDraft(e.target.value)}
                                            placeholder="Từ"
                                            className="input text-xs"
                                        />
                                        <input
                                            type="number"
                                            aria-label="Giá tối đa mỗi đêm (VND)"
                                            min={0}
                                            step={100000}
                                            value={maxDraft}
                                            onChange={(e) => setMaxDraft(e.target.value)}
                                            placeholder="Đến"
                                            className="input text-xs"
                                        />
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            updateParams({
                                                minPrice: sanitizePositivePrice(minDraft) || null,
                                                maxPrice: sanitizePositivePrice(maxDraft) || null,
                                            })
                                        }
                                        className="mt-2 w-full rounded-lg border border-[#315b49] py-1.5 text-xs font-medium text-[#315b49] hover:bg-[#315b49] hover:text-white"
                                    >
                                        Áp dụng mức giá
                                    </button>
                                </div>

                                <div className="space-y-2 border-t border-gray-100 pt-4">
                                    <p className="label text-xs text-gray-600">Nhu cầu & Tình trạng</p>
                                    <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-700">
                                        <input
                                            type="checkbox"
                                            checked={familyOnly}
                                            onChange={(e) => setFamilyOnly(e.target.checked)}
                                            className="h-3.5 w-3.5 accent-[#315b49]"
                                        />
                                        Phòng gia đình / nhóm (≥ 4 khách)
                                    </label>
                                    <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-700">
                                        <input
                                            type="checkbox"
                                            checked={multiRoomOnly}
                                            onChange={(e) => setMultiRoomOnly(e.target.checked)}
                                            className="h-3.5 w-3.5 accent-[#315b49]"
                                        />
                                        Còn từ 2 phòng trống trở lên
                                    </label>
                                </div>

                                {amenities.length > 0 && (
                                    <div className="space-y-2 border-t border-gray-100 pt-4">
                                        <div className="flex items-center justify-between">
                                            <p className="label text-xs text-gray-600">Tiện nghi nổi bật</p>
                                            {selectedAmenityList.length > 0 && (
                                                <span className="text-[11px] font-medium text-[#315b49]">
                                                    Đã chọn {selectedAmenityList.length}
                                                </span>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            {amenities.map((a) => {
                                                const id = String(a.id);
                                                const checked = selectedAmenityList.includes(id);
                                                return (
                                                    <button
                                                        key={a.id}
                                                        type="button"
                                                        aria-pressed={checked}
                                                        onClick={() => toggleAmenity(id)}
                                                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition ${
                                                            checked
                                                                ? "border-[#315b49] bg-[#315b49] font-medium text-white shadow-xs"
                                                                : "border-gray-200 bg-white text-gray-700 hover:border-[#315b49] hover:bg-[#f5f9f0]"
                                                        }`}
                                                    >
                                                        {checked && <span aria-hidden="true">✓</span>}
                                                        <span>{a.name}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </aside>

                    {/* Right Results Area */}
                    <div className="md:col-span-8 lg:col-span-9">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-gray-600">
                                {isBusy ? (
                                    "Đang tìm phòng trống..."
                                ) : searched ? (
                                    <>
                                        Tìm thấy <strong className="text-navy-900">{filteredAndSorted.length}</strong> loại
                                        phòng phù hợp{location ? <> tại <strong>{location}</strong></> : ""}
                                    </>
                                ) : (
                                    ""
                                )}
                            </p>
                            <div className="flex items-center gap-2">
                                <label htmlFor="search-sort" className="whitespace-nowrap text-xs text-gray-500">
                                    Sắp xếp:
                                </label>
                                <select
                                    id="search-sort"
                                    value={sort}
                                    onChange={(e) =>
                                        updateParams({ sort: e.target.value === "recommended" ? null : e.target.value })
                                    }
                                    className="input py-1.5 text-xs"
                                >
                                    <option value="recommended">Đề xuất</option>
                                    <option value="price_asc">Giá thấp đến cao</option>
                                    <option value="price_desc">Giá cao đến thấp</option>
                                    <option value="capacity_desc">Sức chứa lớn nhất</option>
                                    <option value="avail_desc">Còn nhiều phòng nhất</option>
                                </select>
                            </div>
                        </div>

                        {activePills.length > 0 && (
                            <div className="mb-4 flex flex-wrap items-center gap-2">
                                {activePills.map((pill) => (
                                    <span
                                        key={pill.label}
                                        className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e2cd] bg-[#f5f9f0] px-3 py-1 text-xs text-[#315b49]"
                                    >
                                        {pill.label}
                                        <button
                                            type="button"
                                            onClick={pill.onRemove}
                                            aria-label={`Bỏ ${pill.label}`}
                                            className="font-bold hover:text-navy-900"
                                        >
                                            ×
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}

                        {isBusy ? (
                            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                                {[1, 2, 3, 4].map((i) => (
                                    <SkeletonCard key={i} />
                                ))}
                            </div>
                        ) : filteredAndSorted.length > 0 ? (
                            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                                {filteredAndSorted.map((room) => (
                                    <RoomTypeCard
                                        key={`${room.hotelId}-${room.roomTypeId}`}
                                        room={room}
                                        checkIn={checkIn}
                                        checkOut={checkOut}
                                        guests={guests}
                                        onPreview={setPreviewRoom}
                                    />
                                ))}
                            </div>
                        ) : searched ? (
                            <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center">
                                <p className="text-lg font-semibold text-navy-900">
                                    Không tìm thấy phòng phù hợp{location ? ` tại "${location}"` : ""}
                                </p>
                                <p className="mt-1 text-sm text-gray-500">
                                    Thử nới lỏng bộ lọc giá, bỏ bớt tiện nghi hoặc dịch ngày lưu trú để xem thêm lựa chọn.
                                </p>
                                <div className="mt-5 flex flex-wrap justify-center gap-2">
                                    {hasClientFilters && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setNameQuery("");
                                                setFamilyOnly(false);
                                                setMultiRoomOnly(false);
                                            }}
                                            className="btn-secondary text-xs"
                                        >
                                            Bỏ bộ lọc nhanh
                                        </button>
                                    )}
                                    {(minPrice || maxPrice) && (
                                        <button
                                            type="button"
                                            onClick={() => updateParams({ minPrice: null, maxPrice: null })}
                                            className="btn-secondary text-xs"
                                        >
                                            Bỏ giới hạn giá
                                        </button>
                                    )}
                                    {selectedAmenityList.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => updateParams({ amenityIds: null })}
                                            className="btn-secondary text-xs"
                                        >
                                            Bỏ lọc tiện nghi
                                        </button>
                                    )}
                                    {location && (
                                        <button
                                            type="button"
                                            onClick={() => updateParams({ location: null, hotelId: null })}
                                            className="btn-secondary text-xs"
                                        >
                                            Mở rộng ra toàn quốc
                                        </button>
                                    )}
                                    {shiftedIn && shiftedOut && (
                                        <button type="button" onClick={() => shiftDates(1)} className="btn-primary text-xs">
                                            Thử dịch +1 ngày ({shiftedIn} → {shiftedOut})
                                        </button>
                                    )}
                                </div>
                            </div>
                        ) : null}
                    </div>
                </div>
            )}

            {/* ─── Room Detail Preview Modal ─────────────────────────── */}
            {previewRoom && (() => {
                const previewHotel = hotelMap.get(previewRoom.hotelId);
                const amenityNameMap = new Map(amenities.map(a => [a.id, a.name]));
                const roomAmenityNames = (previewDetail?.amenityIds ?? [])
                    .map(id => amenityNameMap.get(id))
                    .filter((name): name is string => Boolean(name));
                const highlightTags = roomAmenityNames.length > 0
                    ? [...roomAmenityNames, "Miễn phí hủy trước 24h"]
                    : ["Wi-Fi tốc độ cao", "Buffet sáng cao cấp", "Điều hòa & Phòng tắm riêng", "Dịch vụ phòng 24/7", "Miễn phí hủy trước 24h"];
                const modalGuestCount = guests > 0 ? Math.min(guests, previewRoom.maxOccupancy) : previewRoom.standardOccupancy;
                const modalBookUrl = `/book?roomTypeId=${previewRoom.roomTypeId}&checkIn=${checkIn}&checkOut=${checkOut}&guestCount=${modalGuestCount}`;

                return (
                    <div
                        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
                        onClick={() => setPreviewRoom(null)}
                        role="dialog"
                        aria-modal="true"
                        aria-label={previewRoom.roomTypeName}
                    >
                        <div
                            className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <button
                                type="button"
                                onClick={() => setPreviewRoom(null)}
                                aria-label="Đóng chi tiết phòng"
                                className="absolute top-3 right-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
                            >
                                ×
                            </button>

                            {(previewDetail?.imageUrl || previewRoom.imageUrl) && (
                                <div className="relative h-72 w-full bg-navy-900 sm:h-80">
                                    <Image
                                        unoptimized
                                        width={1024}
                                        height={768}
                                        src={previewDetail?.imageUrl || previewRoom.imageUrl || ""}
                                        alt={previewRoom.roomTypeName}
                                        className="h-full w-full object-cover"
                                    />
                                </div>
                            )}

                            <div className="space-y-5 p-6">
                                <div>
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-xs font-semibold uppercase tracking-wider text-[#8c6f3e]">
                                            {previewRoom.hotelName}
                                        </p>
                                        {previewHotel && (previewHotel.reviewCount ?? 0) > 0 && previewHotel.averageRating != null && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                                ★ {previewHotel.averageRating.toFixed(1)} ({previewHotel.reviewCount} đánh giá)
                                            </span>
                                        )}
                                    </div>
                                    <h2 className="mt-1 font-heading text-2xl font-bold text-navy-900">
                                        {previewRoom.roomTypeName}
                                    </h2>
                                    {previewHotel?.address && (
                                        <p className="mt-1 text-xs text-gray-500">{previewHotel.address}</p>
                                    )}
                                    <p className="mt-2 text-sm leading-relaxed text-gray-600">
                                        {previewLoading
                                            ? "Đang tải mô tả chi tiết phòng…"
                                            : (previewDetail?.description || "Phòng nghỉ tiêu chuẩn cao cấp, đầy đủ tiện nghi hiện đại.")}
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#e3eadc] bg-[#f7faf5] p-4 text-xs">
                                    <div>
                                        <span className="text-gray-500">Sức chứa tiêu chuẩn / tối đa</span>
                                        <p className="mt-1 font-semibold text-[#1f4b38]">
                                            {previewRoom.standardOccupancy} – {previewRoom.maxOccupancy} khách / phòng
                                        </p>
                                    </div>
                                    <div>
                                        <span className="text-gray-500">Tình trạng phòng trống</span>
                                        <p className={`mt-1 font-semibold ${previewRoom.availableRooms <= 2 ? "text-danger-600" : "text-[#1f4b38]"}`}>
                                            Còn {previewRoom.availableRooms} phòng trống
                                        </p>
                                    </div>
                                    <div>
                                        <span className="text-gray-500">Lịch lưu trú đã chọn</span>
                                        <p className="mt-1 font-semibold text-[#1f4b38]">
                                            {checkIn} → {checkOut} ({previewRoom.nights} đêm)
                                        </p>
                                    </div>
                                    <div>
                                        <span className="text-gray-500">Giờ nhận / trả phòng</span>
                                        <p className="mt-1 font-semibold text-[#1f4b38]">Nhận từ 14:00 · Trả trước 12:00</p>
                                    </div>
                                </div>

                                <div>
                                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                                        Tiện nghi & Chính sách nổi bật
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        {highlightTags.map(tag => (
                                            <span key={tag} className="rounded-full border border-[#d6e2cd] bg-[#f5f9f0] px-3 py-1 text-xs font-medium text-[#2c4d3e]">
                                                {tag}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-gray-100 pt-4">
                                    <div>
                                        <span className="text-xs text-gray-400">
                                            {formatVnd(String(previewRoom.pricePerNight))}/đêm · Tổng ({previewRoom.nights} đêm)
                                        </span>
                                        <p className="font-heading text-2xl font-bold text-brand-600">
                                            {formatVnd(String(previewRoom.totalPrice))}
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Link
                                            href={`/hotels/${previewRoom.hotelId}`}
                                            className="btn-secondary"
                                        >
                                            Xem khách sạn
                                        </Link>
                                        <Link
                                            href={modalBookUrl}
                                            className="btn-primary"
                                        >
                                            Đặt ngay →
                                        </Link>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
}

export default function SearchPage() {
    return (
        <Suspense fallback={<PageLoading />}>
            <SearchContent />
        </Suspense>
    );
}
