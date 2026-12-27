"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { hotelApi } from "@/lib/api/endpoints";
import type { HotelResponse } from "@/lib/api/types";

export function useStaffHotel() {
    const { user, loading: sessionLoading } = useAuth();
    const userId = user?.userId ?? null;
    const role = user?.role ?? null;
    const assignedHotelId = user?.assignedHotelId ?? undefined;
    const isAdmin = role === "ROLE_ADMIN";

    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [selectedHotelId, setSelectedHotelId] = useState<number | undefined>(assignedHotelId);
    const [loadedForUser, setLoadedForUser] = useState<number | null>(null);
    const [hotelError, setHotelError] = useState("");

    useEffect(() => {
        if (!userId || !role) {
            setHotels([]);
            setSelectedHotelId(undefined);
            setLoadedForUser(null);
            setHotelError("");
            return;
        }

        let active = true;
        setHotelError("");

        if (!isAdmin) {
            setSelectedHotelId(assignedHotelId);
            if (!assignedHotelId) {
                setHotels([]);
                setLoadedForUser(userId);
                return;
            }
            hotelApi
                .get(assignedHotelId)
                .then((h) => {
                    if (active) setHotels([h]);
                })
                .catch((err) => {
                    if (active) {
                        setHotels([]);
                        setHotelError(err instanceof Error ? err.message : "Không tải được thông tin khách sạn.");
                    }
                })
                .finally(() => {
                    if (active) setLoadedForUser(userId);
                });
            return () => {
                active = false;
            };
        }

        hotelApi
            .list()
            .then((list) => {
                if (!active) return;
                const activeHotels = list.filter((h) => h.active);
                setHotels(activeHotels);
                setSelectedHotelId((prev) => {
                    if (prev && activeHotels.some((h) => h.id === prev)) return prev;
                    if (assignedHotelId && activeHotels.some((h) => h.id === assignedHotelId)) return assignedHotelId;
                    return activeHotels[0]?.id;
                });
            })
            .catch((err) => {
                if (active) {
                    setHotels([]);
                    setSelectedHotelId(undefined);
                    setHotelError(err instanceof Error ? err.message : "Không tải được danh sách khách sạn.");
                }
            })
            .finally(() => {
                if (active) setLoadedForUser(userId);
            });

        return () => {
            active = false;
        };
    }, [userId, role, assignedHotelId, isAdmin]);

    const hotelId = isAdmin ? selectedHotelId : assignedHotelId;
    const ready = !sessionLoading && (!userId || loadedForUser === userId);

    return {
        user,
        isAdmin,
        hotelId,
        hotels,
        hotelError,
        setSelectedHotelId,
        ready,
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
    if (hotels.length === 0) {
        return (
            <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs text-gray-500">
                Chưa có khách sạn hoạt động
            </span>
        );
    }
    return (
        <label className="flex items-center gap-2 text-xs text-gray-600">
            <span className="whitespace-nowrap font-medium">Khách sạn:</span>
            <select
                className="input !w-auto !py-1.5 !text-xs"
                value={hotelId ?? ""}
                onChange={(e) => onChange(Number(e.target.value) || undefined)}
            >
                {hotels.map((h) => (
                    <option key={h.id} value={h.id}>
                        {h.name}
                    </option>
                ))}
            </select>
        </label>
    );
}
