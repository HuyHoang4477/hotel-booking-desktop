"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adminBookingApi, bookingApi } from "@/lib/api/endpoints";
import type { BookingResponse } from "@/lib/api/types";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export default function StaffCheckinPage() {
    const { isAdmin, hotelId, hotels, hotelError, setSelectedHotelId, ready } = useStaffHotel();
    const [bookings, setBookings] = useState<BookingResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [actingId, setActingId] = useState<number | null>(null);
    const [error, setError] = useState("");
    const [tab, setTab] = useState<"checkin" | "checkout">("checkin");
    const seqRef = useRef(0);

    const load = useCallback(async () => {
        if (!hotelId) {
            setBookings([]);
            setError("");
            setLoading(false);
            return;
        }
        const seq = ++seqRef.current;
        setLoading(true);
        setBookings([]);
        setError("");
        try {
            const status = tab === "checkin" ? "CONFIRMED" : "CHECKED_IN";
            const data = await adminBookingApi.list({ hotelId, status }, "");
            if (seq === seqRef.current) setBookings(data);
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không thể tải danh sách đặt phòng.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [hotelId, tab]);

    useEffect(() => {
        if (!ready) return;
        void load();
        return () => {
            seqRef.current += 1;
        };
    }, [ready, load]);

    const handleAction = async (booking: BookingResponse) => {
        if (actingId !== null) return;
        setActingId(booking.id);
        setError("");
        try {
            // Drive the mutation from the booking's actual status, never from the currently selected tab.
            if (booking.status === "CONFIRMED") await bookingApi.checkIn(booking.id, "");
            else if (booking.status === "CHECKED_IN") await bookingApi.checkOut(booking.id, "");
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể thực hiện thao tác.");
        } finally {
            setActingId(null);
        }
    };

    const activeCount = loading ? "…" : String(bookings.length);

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-navy-900">Check-in / Check-out</h1>
                <StaffHotelPicker isAdmin={isAdmin} hotels={hotels} hotelId={hotelId} onChange={setSelectedHotelId} />
            </div>

            <div className="flex gap-2" role="tablist" aria-label="Chế độ nhận trả phòng">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "checkin"}
                    onClick={() => setTab("checkin")}
                    className={`btn inline-flex items-center gap-2 ${tab === "checkin" ? "btn-primary" : "btn-secondary"}`}
                >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" />
                    </svg>
                    Check-in ({tab === "checkin" ? activeCount : "—"})
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === "checkout"}
                    onClick={() => setTab("checkout")}
                    className={`btn inline-flex items-center gap-2 ${tab === "checkout" ? "btn-primary" : "btn-secondary"}`}
                >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
                    </svg>
                    Check-out ({tab === "checkout" ? activeCount : "—"})
                </button>
            </div>

            {(error || hotelError) && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    <span>{error || hotelError}</span>
                    {hotelId && (
                        <button type="button" onClick={() => void load()} className="btn-secondary btn-sm">
                            Thử lại
                        </button>
                    )}
                </div>
            )}

            {!ready || (hotelId && loading) ? (
                <div className="space-y-3" aria-hidden="true">
                    {[...Array(3)].map((_, i) => (
                        <div key={i} className="h-24 skeleton rounded-lg" />
                    ))}
                </div>
            ) : !hotelId ? (
                <div className="card-static p-12 text-center text-gray-500">
                    {isAdmin
                        ? "Chưa có khách sạn đang hoạt động."
                        : "Tài khoản lễ tân chưa được gán khách sạn. Vui lòng liên hệ Admin."}
                </div>
            ) : bookings.length === 0 ? (
                <div className="card-static p-12 text-center text-gray-500">
                    {tab === "checkin" ? "Không có booking nào chờ check-in" : "Không có khách nào đang ở"}
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {bookings.map((b) => {
                        const isCheckin = b.status === "CONFIRMED";
                        return (
                            <div key={b.id} className="card-static p-5">
                                <div className="flex items-center justify-between mb-3">
                                    <span className="font-mono text-sm font-bold text-brand-500">{b.code}</span>
                                    <span className={`badge ${isCheckin ? "badge-success" : "badge-info"}`}>
                                        {isCheckin ? "Chờ check-in" : "Đang ở"}
                                    </span>
                                </div>
                                <p className="text-sm font-medium text-gray-900">{b.roomTypeName}</p>
                                {b.assignedRoomNumber && (
                                    <p className="mt-1 text-xs font-semibold text-[#1f4b38]">
                                        Phòng đã gán: #{b.assignedRoomNumber}
                                    </p>
                                )}
                                <p className="text-xs text-gray-500 mt-1">
                                    {b.checkIn} → {b.checkOut} · {b.guestCount} khách
                                </p>
                                <p className="text-sm font-semibold text-navy-900 mt-2">
                                    {vndFormatter.format(b.totalPrice)}
                                </p>
                                <button
                                    type="button"
                                    disabled={actingId !== null}
                                    onClick={() => void handleAction(b)}
                                    className={`mt-4 w-full ${isCheckin ? "btn-primary" : "btn-secondary"}`}
                                >
                                    {actingId === b.id
                                        ? "Đang xử lý…"
                                        : isCheckin
                                            ? "Xác nhận Check-in"
                                            : "Xác nhận Check-out"}
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
