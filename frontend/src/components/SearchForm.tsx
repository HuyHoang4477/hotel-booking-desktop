"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { hotelApi } from "@/lib/api/endpoints";
import type { HotelResponse } from "@/lib/api/types";
import { addHotelDays, diffHotelNights, getHotelToday, isValidIsoDate } from "@/lib/date";
import { buildDestinationCounts, matchesLocationQuery, normalizeVi } from "@/lib/search/locations";

interface SearchFormProps {
    defaultLocation?: string;
    defaultCheckIn?: string;
    defaultCheckOut?: string;
    defaultGuests?: number;
    defaultRooms?: number;
    defaultHotelId?: string;
    /** Optional pre-fetched hotel list to avoid duplicate /api/hotels fetches. */
    hotels?: HotelResponse[];
    filters?: { minPrice: string; maxPrice: string; amenityIds: string; sort?: string };
    compact?: boolean;
    className?: string;
}

export function SearchForm({
    defaultLocation = "",
    defaultCheckIn,
    defaultCheckOut,
    defaultGuests,
    defaultRooms,
    defaultHotelId,
    hotels: providedHotels,
    filters,
    compact = false,
    className = "",
}: SearchFormProps) {
    const router = useRouter();
    const idPrefix = useId();
    const today = getHotelToday();
    const initialCheckIn = isValidIsoDate(defaultCheckIn) ? defaultCheckIn : addHotelDays(today, 1);
    const initialCheckOut =
        isValidIsoDate(defaultCheckOut) && defaultCheckOut > initialCheckIn
            ? defaultCheckOut
            : addHotelDays(initialCheckIn, 1);

    const [location, setLocation] = useState(defaultLocation);
    const [selectedHotelId, setSelectedHotelId] = useState(defaultHotelId || "");
    const [checkIn, setCheckIn] = useState(initialCheckIn);
    const [checkOut, setCheckOut] = useState(initialCheckOut);
    const [guests, setGuests] = useState(defaultGuests || 2);
    const [rooms, setRooms] = useState(defaultRooms || 1);

    const [fetchedHotels, setFetchedHotels] = useState<HotelResponse[]>([]);
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const locationBoxRef = useRef<HTMLDivElement | null>(null);

    const hotels = providedHotels ?? fetchedHotels;

    useEffect(() => {
        setLocation(defaultLocation);
    }, [defaultLocation]);

    useEffect(() => {
        setSelectedHotelId(defaultHotelId || "");
    }, [defaultHotelId]);

    useEffect(() => {
        if (isValidIsoDate(defaultCheckIn)) {
            setCheckIn(defaultCheckIn);
        }
    }, [defaultCheckIn]);

    useEffect(() => {
        if (isValidIsoDate(defaultCheckOut)) {
            setCheckOut(defaultCheckOut);
        }
    }, [defaultCheckOut]);

    useEffect(() => {
        if (defaultGuests && Number.isFinite(defaultGuests)) {
            setGuests(Math.max(1, Math.min(20, defaultGuests)));
        }
    }, [defaultGuests]);

    useEffect(() => {
        if (defaultRooms && Number.isFinite(defaultRooms)) {
            setRooms(Math.max(1, Math.min(10, defaultRooms)));
        }
    }, [defaultRooms]);

    useEffect(() => {
        if (compact || providedHotels !== undefined) return;
        let active = true;
        hotelApi
            .list()
            .then((items) => {
                if (active) setFetchedHotels(items.filter((h) => h.active));
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, [compact, providedHotels]);

    useEffect(() => {
        const handleOutside = (e: MouseEvent) => {
            if (locationBoxRef.current && !locationBoxRef.current.contains(e.target as Node)) {
                setDropdownOpen(false);
            }
        };
        document.addEventListener("mousedown", handleOutside);
        return () => document.removeEventListener("mousedown", handleOutside);
    }, []);

    const destinations = useMemo(() => buildDestinationCounts(hotels), [hotels]);
    const filteredDestinations = useMemo(() => {
        const q = normalizeVi(location);
        if (!q) return destinations.slice(0, 8);
        return destinations
            .filter(
                (d) =>
                    normalizeVi(d.option.label).includes(q) ||
                    d.option.aliases.some(
                        (a) => a.includes(q) || a.replace(/\s+/g, "").includes(q.replace(/\s+/g, ""))
                    )
            )
            .slice(0, 6);
    }, [destinations, location]);

    const filteredHotels = useMemo(() => {
        if (!location.trim()) return [];
        return hotels.filter((h) => matchesLocationQuery(h, location)).slice(0, 5);
    }, [hotels, location]);

    const nights = diffHotelNights(checkIn, checkOut);
    const hasDropdownOptions = filteredDestinations.length > 0 || filteredHotels.length > 0;
    const isListVisible = dropdownOpen && hasDropdownOptions;
    const listboxId = `${idPrefix}-location-listbox`;
    const locationInputId = `${idPrefix}-location`;
    const checkInInputId = `${idPrefix}-check-in`;
    const checkOutInputId = `${idPrefix}-check-out`;
    const guestsInputId = `${idPrefix}-guests`;
    const roomsInputId = `${idPrefix}-rooms`;

    const handleCheckInChange = (nextCheckIn: string) => {
        setCheckIn(nextCheckIn);
        if (isValidIsoDate(nextCheckIn) && (!isValidIsoDate(checkOut) || nextCheckIn >= checkOut)) {
            setCheckOut(addHotelDays(nextCheckIn, 1));
        }
    };

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        const safeCheckIn = !isValidIsoDate(checkIn) || checkIn < today ? today : checkIn;
        const safeCheckOut =
            !isValidIsoDate(checkOut) || checkOut <= safeCheckIn
                ? addHotelDays(safeCheckIn, 1)
                : checkOut;
        const params = new URLSearchParams({
            checkIn: safeCheckIn,
            checkOut: safeCheckOut,
            guests: String(Math.max(1, Math.min(20, guests || 1))),
            rooms: String(Math.max(1, Math.min(10, rooms || 1))),
        });
        const cleanLoc = location.trim();
        if (cleanLoc) params.set("location", cleanLoc);
        if (selectedHotelId) params.set("hotelId", selectedHotelId);
        if (filters?.minPrice) params.set("minPrice", filters.minPrice);
        if (filters?.maxPrice) params.set("maxPrice", filters.maxPrice);
        if (filters?.amenityIds) params.set("amenityIds", filters.amenityIds);
        if (filters?.sort) params.set("sort", filters.sort);
        setDropdownOpen(false);
        router.push(`/search?${params.toString()}`);
    };

    if (compact) {
        return (
            <form onSubmit={handleSubmit} className={`flex flex-wrap items-end gap-3 ${className}`}>
                <div>
                    <label htmlFor={checkInInputId} className="label">
                        Nhận phòng
                    </label>
                    <input
                        id={checkInInputId}
                        type="date"
                        value={checkIn}
                        onChange={(e) => handleCheckInChange(e.target.value)}
                        min={today}
                        className="input"
                        required
                    />
                </div>
                <div>
                    <label htmlFor={checkOutInputId} className="label">
                        Trả phòng
                    </label>
                    <input
                        id={checkOutInputId}
                        type="date"
                        value={checkOut}
                        onChange={(e) => setCheckOut(e.target.value)}
                        min={isValidIsoDate(checkIn) ? addHotelDays(checkIn, 1) : addHotelDays(today, 1)}
                        className="input"
                        required
                    />
                </div>
                <div>
                    <label htmlFor={guestsInputId} className="label">
                        Khách
                    </label>
                    <input
                        id={guestsInputId}
                        type="number"
                        value={guests}
                        onChange={(e) => setGuests(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                        min={1}
                        max={20}
                        className="input w-20"
                        required
                    />
                </div>
                <button type="submit" className="btn-primary">
                    Tìm
                </button>
            </form>
        );
    }

    return (
        <form onSubmit={handleSubmit} className={`glass relative z-40 rounded-2xl p-5 shadow-glass-lg ${className}`}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
                <div ref={locationBoxRef} className="relative z-50 lg:col-span-4">
                    <label htmlFor={locationInputId} className="label text-navy-800">
                        Địa điểm hoặc tên khách sạn
                    </label>
                    <div className="relative">
                        <input
                            id={locationInputId}
                            type="text"
                            role="combobox"
                            aria-expanded={isListVisible}
                            aria-controls={listboxId}
                            aria-autocomplete="list"
                            value={location}
                            onFocus={() => setDropdownOpen(true)}
                            onChange={(e) => {
                                setLocation(e.target.value);
                                setSelectedHotelId("");
                                setDropdownOpen(true);
                            }}
                            onKeyDown={(e) => {
                                if (e.key === "Escape") setDropdownOpen(false);
                            }}
                            placeholder="Hạ Long, Hải Phòng, Hội An, Phú Quốc, Nha Trang..."
                            className="input pr-8"
                            autoComplete="off"
                        />
                        {location && (
                            <button
                                type="button"
                                onClick={() => {
                                    setLocation("");
                                    setSelectedHotelId("");
                                }}
                                aria-label="Xóa địa điểm"
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-800"
                            >
                                ×
                            </button>
                        )}
                    </div>

                    {isListVisible && (
                        <div
                            id={listboxId}
                            role="listbox"
                            aria-label="Gợi ý địa điểm và khách sạn"
                            className="absolute left-0 right-0 z-[100] mt-2 max-h-80 overflow-y-auto rounded-xl border border-[#dce4d5] bg-white p-2 shadow-2xl ring-1 ring-black/5"
                        >
                            {filteredDestinations.length > 0 && (
                                <div>
                                    <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                                        Điểm đến phổ biến
                                    </p>
                                    {filteredDestinations.map((d) => (
                                        <button
                                            type="button"
                                            role="option"
                                            aria-selected={location === d.option.label}
                                            key={d.option.key}
                                            onClick={() => {
                                                setLocation(d.option.label);
                                                setSelectedHotelId("");
                                                setDropdownOpen(false);
                                            }}
                                            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm text-gray-800 hover:bg-[#f4f7f1]"
                                        >
                                            <span className="font-medium">{d.option.label}</span>
                                            <span className="text-xs text-gray-500">{d.count} khách sạn</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                            {filteredHotels.length > 0 && (
                                <div className="mt-1 border-t border-gray-100 pt-1">
                                    <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                                        Khách sạn cụ thể
                                    </p>
                                    {filteredHotels.map((h) => (
                                        <button
                                            type="button"
                                            role="option"
                                            aria-selected={selectedHotelId === String(h.id)}
                                            key={h.id}
                                            onClick={() => {
                                                setLocation(h.name);
                                                setSelectedHotelId(String(h.id));
                                                setDropdownOpen(false);
                                            }}
                                            className="flex w-full flex-col rounded-lg px-2.5 py-2 text-left hover:bg-[#f4f7f1]"
                                        >
                                            <span className="text-sm font-medium text-navy-900">{h.name}</span>
                                            <span className="truncate text-xs text-gray-500">{h.address}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div className="lg:col-span-2">
                    <label htmlFor={checkInInputId} className="label text-navy-800">
                        Nhận phòng
                    </label>
                    <input
                        id={checkInInputId}
                        type="date"
                        value={checkIn}
                        onChange={(e) => handleCheckInChange(e.target.value)}
                        min={today}
                        className="input"
                        required
                    />
                </div>

                <div className="lg:col-span-2">
                    <label htmlFor={checkOutInputId} className="label flex items-center justify-between text-navy-800">
                        <span>Trả phòng</span>
                        {nights > 0 && (
                            <span className="rounded bg-[#edf3e8] px-1.5 py-0.5 text-[11px] font-semibold text-[#315b49]">
                                {nights} đêm
                            </span>
                        )}
                    </label>
                    <input
                        id={checkOutInputId}
                        type="date"
                        value={checkOut}
                        onChange={(e) => setCheckOut(e.target.value)}
                        min={isValidIsoDate(checkIn) ? addHotelDays(checkIn, 1) : addHotelDays(today, 1)}
                        className="input"
                        required
                    />
                </div>

                <div className="grid grid-cols-2 gap-2 lg:col-span-2">
                    <div>
                        <label htmlFor={guestsInputId} className="label text-navy-800">
                            Khách
                        </label>
                        <input
                            id={guestsInputId}
                            type="number"
                            value={guests}
                            onChange={(e) => setGuests(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                            min={1}
                            max={20}
                            className="input"
                            required
                        />
                    </div>
                    <div>
                        <label htmlFor={roomsInputId} className="label text-navy-800">
                            Phòng
                        </label>
                        <input
                            id={roomsInputId}
                            type="number"
                            value={rooms}
                            onChange={(e) => setRooms(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                            min={1}
                            max={10}
                            className="input"
                            required
                        />
                    </div>
                </div>

                <div className="flex items-end lg:col-span-2">
                    <button type="submit" className="btn-primary h-[42px] w-full">
                        <svg
                            className="h-4 w-4"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                            aria-hidden="true"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                            />
                        </svg>
                        Tìm phòng
                    </button>
                </div>
            </div>
        </form>
    );
}
