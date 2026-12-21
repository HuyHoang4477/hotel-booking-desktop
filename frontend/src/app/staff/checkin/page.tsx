"use client";

import { useCallback, useEffect, useState } from "react";
import { adminBookingApi, bookingApi } from "@/lib/api/endpoints";
import type { BookingResponse } from "@/lib/api/types";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

export default function StaffCheckinPage() {
    const { isAdmin, hotelId, hotels, setSelectedHotelId, ready } = useStaffHotel();
    const [bookings, setBookings] = useState<BookingResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [tab, setTab] = useState<"checkin" | "checkout">("checkin");

    const token = ""; // HttpOnly session is attached by the Next.js API proxy.

    const load = useCallback(async () => {
        if (!hotelId) { setBookings([]); setLoading(false); return; }
        setLoading(true);
        setError("");
        try {
            const status = tab === "checkin" ? "CONFIRMED" : "CHECKED_IN";
            const data = await adminBookingApi.list({ hotelId, status }, token);
            setBookings(data);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể tải danh sách đặt phòng.");
        } finally { setLoading(false); }
    }, [hotelId, tab]);
    useEffect(() => { if (ready) void load(); }, [ready, load]);

    const handleAction = async (id: number) => {
        setError("");
        try {
            if (tab === "checkin") await bookingApi.checkIn(id, token);
            else await bookingApi.checkOut(id, token);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể thực hiện thao tác.");
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-navy-900">Check-in / Check-out</h1>
                <StaffHotelPicker isAdmin={isAdmin} hotels={hotels} hotelId={hotelId} onChange={setSelectedHotelId} />
            </div>

            <div className="flex gap-2">
                <button onClick={() => setTab("checkin")} className={`btn inline-flex items-center gap-2 ${tab === "checkin" ? "btn-primary" : "btn-secondary"}`}>
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" />
                    </svg>
                    Check-in ({tab === "checkin" ? bookings.length : "..."})
                </button>
                <button onClick={() => setTab("checkout")} className={`btn inline-flex items-center gap-2 ${tab === "checkout" ? "btn-primary" : "btn-secondary"}`}>
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
                    </svg>
                    Check-out ({tab === "checkout" ? bookings.length : "..."})
                </button>
            </div>

            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

            {loading ? (
                <div className="space-y-3">{[...Array(3)].map((_, i) => <div key={i} className="h-24 skeleton rounded-lg" />)}</div>
            ) : bookings.length === 0 ? (
                <div className="card-static p-12 text-center text-gray-400">
                    {tab === "checkin" ? "Không có booking nào chờ check-in" : "Không có khách nào đang ở"}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {bookings.map(b => (
                        <div key={b.id} className="card-static p-5">
                            <div className="flex items-center justify-between mb-3">
                                <span className="font-mono text-sm font-bold text-brand-500">{b.code}</span>
                                <span className={`badge ${tab === "checkin" ? "badge-success" : "badge-info"}`}>
                                    {tab === "checkin" ? "Chờ check-in" : "Đang ở"}
                                </span>
                            </div>
                            <p className="text-sm font-medium text-gray-900">{b.roomTypeName}</p>
                            {b.assignedRoomNumber && (
                                <p className="mt-1 text-xs font-semibold text-[#1f4b38]">Phòng đã gán: #{b.assignedRoomNumber}</p>
                            )}
                            <p className="text-xs text-gray-500 mt-1">{b.checkIn} → {b.checkOut} · {b.guestCount} khách</p>
                            <p className="text-sm font-semibold text-navy-900 mt-2">
                                {new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(b.totalPrice)}
                            </p>
                            <button onClick={() => handleAction(b.id)}
                                className={`mt-4 w-full ${tab === "checkin" ? "btn-primary" : "btn-secondary"}`}>
                                {tab === "checkin" ? "Xác nhận Check-in" : "Xác nhận Check-out"}
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
