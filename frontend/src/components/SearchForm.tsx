"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { availabilityApi } from "@/lib/api/endpoints";

interface SearchFormProps {
    defaultCheckIn?: string;
    defaultCheckOut?: string;
    defaultGuests?: number;
    defaultRooms?: number;
    defaultHotelId?: string;
    filters?: { minPrice: string; maxPrice: string; amenityIds: string };
    compact?: boolean;
    className?: string;
}

const hotelDateFormat = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
});

function addDays(date: string, days: number) {
    const result = new Date(date);
    result.setUTCDate(result.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
}

export function SearchForm({
    defaultCheckIn,
    defaultCheckOut,
    defaultGuests,
    defaultRooms,
    defaultHotelId,
    filters,
    compact = false,
    className = "",
}: SearchFormProps) {
    const router = useRouter();
    const today = hotelDateFormat.format(new Date());
    const [checkIn, setCheckIn] = useState(defaultCheckIn || addDays(today, 1));
    const [checkOut, setCheckOut] = useState(defaultCheckOut || addDays(today, 2));
    const [guests, setGuests] = useState(defaultGuests || 2);
    const [rooms, setRooms] = useState(defaultRooms || 1);

    const [amenities, setAmenities] = useState<{ id: number; name: string }[]>([]);
    const [amenitiesError, setAmenitiesError] = useState(false);
    const [selectedAmenities, setSelectedAmenities] = useState(filters?.amenityIds.split(",").filter(Boolean) ?? []);
    const showFilters = filters !== undefined;

    useEffect(() => {
        if (!showFilters) return;
        let active = true;
        availabilityApi.amenities().then(items => {
            if (active) setAmenities(items);
        }).catch(() => {
            if (active) setAmenitiesError(true);
        });
        return () => { active = false; };
    }, [showFilters]);

    const handleSubmit = (e: FormEvent) => {
        e.preventDefault();
        const params = new URLSearchParams({
            checkIn,
            checkOut,
            guests: String(guests),
            rooms: String(rooms),
        });
        if (defaultHotelId) params.set("hotelId", defaultHotelId);
        if (showFilters) {
            const fields = new FormData(e.currentTarget as HTMLFormElement);
            for (const key of ["minPrice", "maxPrice"]) {
                const value = fields.get(key);
                if (typeof value === "string" && value) params.set(key, value);
            }
            if (selectedAmenities.length) params.set("amenityIds", selectedAmenities.join(","));
        }
        router.push(`/search?${params.toString()}`);
    };

    if (compact) {
        return (
            <form onSubmit={handleSubmit} className={`flex flex-wrap items-end gap-3 ${className}`}>
                <div>
                    <label className="label">Nhận phòng</label>
                    <input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} min={today} className="input" required />
                </div>
                <div>
                    <label className="label">Trả phòng</label>
                    <input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} min={checkIn || today} className="input" required />
                </div>
                <div>
                    <label className="label">Khách</label>
                    <input type="number" value={guests} onChange={(e) => setGuests(Number(e.target.value))} min={1} max={20} className="input w-20" required />
                </div>
                <button type="submit" className="btn-primary">Tìm</button>
            </form>
        );
    }

    return (
        <form onSubmit={handleSubmit} className={`glass rounded-2xl p-6 shadow-glass-lg ${className}`}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                    <label className="label text-navy-800">Nhận phòng</label>
                    <input
                        type="date"
                        value={checkIn}
                        onChange={(e) => {
                            setCheckIn(e.target.value);
                            if (e.target.value && e.target.value >= checkOut) {
                                setCheckOut(addDays(e.target.value, 1));
                            }
                        }}
                        min={today}
                        className="input"
                        required
                    />
                </div>
                <div>
                    <label className="label text-navy-800">Trả phòng</label>
                    <input
                        type="date"
                        value={checkOut}
                        onChange={(e) => setCheckOut(e.target.value)}
                        min={checkIn || today}
                        className="input"
                        required
                    />
                </div>
                <div>
                    <label className="label text-navy-800">Khách mỗi phòng</label>
                    <input
                        type="number"
                        value={guests}
                        onChange={(e) => setGuests(Number(e.target.value))}
                        min={1}
                        max={20}
                        className="input"
                        required
                    />
                </div>
                <div>
                    <label className="label text-navy-800">Số phòng</label>
                    <input
                        type="number"
                        value={rooms}
                        onChange={(e) => setRooms(Number(e.target.value))}
                        min={1}
                        max={10}
                        className="input"
                        required
                    />
                </div>
                <div className="flex items-end">
                    <button type="submit" className="btn-primary btn-lg w-full">
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                        Tìm phòng
                    </button>
                </div>
            </div>
            {filters && (
                <fieldset className="mt-4 space-y-3 border-t pt-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="label">
                            Giá tối thiểu mỗi đêm (VND)
                            <input type="number" name="minPrice" className="input" min={0} defaultValue={filters.minPrice} />
                        </label>
                        <label className="label">
                            Giá tối đa mỗi đêm (VND)
                            <input type="number" name="maxPrice" className="input" min={0} defaultValue={filters.maxPrice} />
                        </label>
                    </div>
                    <fieldset>
                        <legend className="label">Tiện nghi</legend>
                        <div className="flex flex-wrap gap-x-4 gap-y-2">
                            {amenities.map(amenity => {
                                const id = String(amenity.id);
                                return (
                                    <label key={id} className="flex items-center gap-2 text-sm">
                                        <input type="checkbox" checked={selectedAmenities.includes(id)}
                                            onChange={e => setSelectedAmenities(e.target.checked
                                                ? [...selectedAmenities, id]
                                                : selectedAmenities.filter(selected => selected !== id))} />
                                        {amenity.name}
                                    </label>
                                );
                            })}
                        </div>
                        {amenitiesError && <p role="alert" className="text-sm text-red-600">Không tải được danh sách tiện nghi.</p>}
                    </fieldset>
                </fieldset>
            )}
        </form>
    );
}
