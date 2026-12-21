"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { hotelApi } from "@/lib/api/endpoints";
import type { HotelResponse } from "@/lib/api/types";

export function useStaffHotel() {
    const { user, loading: sessionLoading } = useAuth();
    const isAdmin = user?.role === "ROLE_ADMIN";
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [selectedHotelId, setSelectedHotelId] = useState<number | undefined>(user?.assignedHotelId ?? undefined);
    const [loadingHotels, setLoadingHotels] = useState(false);

    useEffect(() => {
        if (!user) return;
        let active = true;
        if (!isAdmin) {
            const assignedId = user.assignedHotelId ?? undefined;
            setSelectedHotelId(assignedId);
            if (!assignedId) {
                setHotels([]);
                return;
            }
            hotelApi.get(assignedId)
                .then((h) => { if (active) setHotels([h]); })
                .catch(() => { if (active) setHotels([]); });
            return () => { active = false; };
        }
        setLoadingHotels(true);
        hotelApi.list()
            .then((list) => {
                if (!active) return;
                const activeHotels = list.filter((h) => h.active);
                setHotels(activeHotels);
                setSelectedHotelId((prev) => prev ?? user.assignedHotelId ?? activeHotels[0]?.id);
            })
            .catch(() => {})
            .finally(() => { if (active) setLoadingHotels(false); });
        return () => { active = false; };
    }, [user, isAdmin]);

    const hotelId = isAdmin ? selectedHotelId : (user?.assignedHotelId ?? undefined);

    return {
        user,
        isAdmin,
        hotelId,
        hotels,
        setSelectedHotelId,
        ready: !sessionLoading && (!isAdmin || !loadingHotels),
    };
}

export function StaffHotelPicker({
    isAdmin,
    hotels,
    hotelId,
    onChange,
}: {
    isAdmin: boolean;
    hotels: HotelResponse[];
    hotelId?: number;
    onChange: (id: number | undefined) => void;
}) {
    if (!isAdmin) {
        const assigned = hotels.find((h) => h.id === hotelId) ?? hotels[0];
        if (!hotelId) {
            return (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                    Chưa được gán khách sạn — liên hệ Admin
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d6e2cd] bg-[#f5f9f0] px-3.5 py-1.5 text-xs font-semibold text-[#1f4b38]">
                <span aria-hidden="true">🏨</span>
                <span>{assigned ? assigned.name : `Khách sạn #${hotelId}`}</span>
            </span>
        );
    }
    if (hotels.length === 0) return null;
    return (
        <label className="flex items-center gap-2 text-xs text-gray-600">
            <span className="whitespace-nowrap font-medium">Khách sạn:</span>
            <select
                className="input !w-auto !py-1.5 !text-xs"
                value={hotelId ?? ""}
                onChange={(e) => onChange(Number(e.target.value) || undefined)}
            >
                {hotels.map((h) => (
                    <option key={h.id} value={h.id}>{h.name}</option>
                ))}
            </select>
        </label>
    );
}
