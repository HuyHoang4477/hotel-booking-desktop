"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { adminDashboardApi, adminBookingApi } from "@/lib/api/endpoints";
import type { DashboardTimelineResponse, BookingResponse } from "@/lib/api/types";
import { addHotelDays, formatDayMonth, getHotelToday } from "@/lib/date";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

const STATUS_LABEL: Record<string, string> = {
    PENDING_PAYMENT: "Chờ TT",
    CONFIRMED: "Xác nhận",
    CHECKED_IN: "Đã nhận",
    CHECKED_OUT: "Đã trả",
    CANCELLED: "Hủy",
    EXPIRED: "Hết hạn",
};

const STATUS_BADGE: Record<string, string> = {
    PENDING_PAYMENT: "badge-warning",
    CONFIRMED: "badge-success",
    CHECKED_IN: "badge-info",
    CHECKED_OUT: "badge-neutral",
    CANCELLED: "badge-danger",
    EXPIRED: "badge-neutral",
};

export default function StaffDashboardPage() {
    const { isAdmin, hotelId, hotels, hotelError, setSelectedHotelId, ready } = useStaffHotel();
    const [timeline, setTimeline] = useState<DashboardTimelineResponse | null>(null);
    const [recentBookings, setRecentBookings] = useState<BookingResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const seqRef = useRef(0);

    const load = useCallback(async () => {
        if (!hotelId) {
            setTimeline(null);
            setRecentBookings([]);
            setError("");
            setLoading(false);
            return;
        }
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        setTimeline(null);
        setRecentBookings([]);
        const today = getHotelToday();
        const future = addHotelDays(today, 14);

        try {
            const [tl, bk] = await Promise.all([
                adminDashboardApi.timeline({ hotelId, from: today, to: future }, ""),
                adminBookingApi.list({ hotelId }, ""),
            ]);
            if (seq !== seqRef.current) return;
            setTimeline(tl);
            setRecentBookings(bk.slice(0, 10));
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không tải được tổng quan lễ tân.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [hotelId]);

    useEffect(() => {
        if (!ready) return;
        void load();
        return () => {
            seqRef.current += 1;
        };
    }, [ready, load]);

    if (!ready) {
        return (
            <div className="space-y-4" aria-hidden="true">
                {[...Array(4)].map((_, i) => (
                    <div key={i} className="h-20 skeleton rounded-lg" />
                ))}
            </div>
        );
    }

    if (!hotelId) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <div className="card-static p-8 text-center">
                    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#ede1c8] bg-[#faf5ea] text-[#8d6d3b]">
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" />
                            <path d="M12 8v4.5M12 16h.01" />
                        </svg>
                    </div>
                    <h1 className="text-lg font-semibold text-gray-900">
                        {hotelError
                            ? "Không tải được danh sách khách sạn"
                            : isAdmin
                                ? "Chưa có khách sạn đang hoạt động"
                                : "Chưa được gán khách sạn"}
                    </h1>
                    <p className="mt-2 text-sm text-gray-500">
                        {hotelError
                            ? hotelError
                            : isAdmin
                                ? "Vui lòng kích hoạt hoặc thêm khách sạn trong mục Quản lý Khách sạn."
                                : "Vui lòng liên hệ Admin để được gán khách sạn phụ trách tại mục Người dùng."}
                    </p>
                </div>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="space-y-4" aria-hidden="true">
                {[...Array(4)].map((_, i) => (
                    <div key={i} className="h-20 skeleton rounded-lg" />
                ))}
            </div>
        );
    }

    return (
        <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Tổng quan lễ tân</h1>
                    <p className="mt-1 text-sm text-gray-500">
                        {timeline?.hotelName || hotels.find((h) => h.id === hotelId)?.name || ""} — 14 ngày tới
                    </p>
                </div>
                <StaffHotelPicker isAdmin={isAdmin} hotels={hotels} hotelId={hotelId} onChange={setSelectedHotelId} />
            </div>

            {error && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <span>{error}</span>
                    <button type="button" onClick={() => void load()} className="btn-secondary btn-sm">
                        Thử lại
                    </button>
                </div>
            )}

            {/* Timeline */}
            {timeline && (
                <div className="card-static overflow-x-auto p-4">
                    <h2 className="mb-4 text-lg font-semibold">Tình trạng phòng</h2>
                    {timeline.roomTypes.length === 0 ? (
                        <p className="py-4 text-sm text-gray-500">Khách sạn chưa có dữ liệu loại phòng.</p>
                    ) : (
                        timeline.roomTypes.map((rt) => (
                            <div key={rt.roomTypeId} className="mb-4">
                                <p className="text-sm font-medium text-gray-700 mb-2">{rt.roomTypeName}</p>
                                <div className="flex gap-1">
                                    {rt.days.map((day) => {
                                        const pct = day.totalRooms > 0 ? (day.bookedRooms / day.totalRooms) * 100 : 0;
                                        const summary = `${day.date}: còn ${day.availableRooms}/${day.totalRooms} phòng trống`;
                                        return (
                                            <div key={day.date} className="flex flex-col items-center" title={summary}>
                                                <div
                                                    aria-label={summary}
                                                    className={`h-8 w-8 rounded text-[10px] font-bold flex items-center justify-center ${
                                                        pct >= 100
                                                            ? "bg-red-500 text-white"
                                                            : pct >= 70
                                                                ? "bg-amber-400 text-white"
                                                                : "bg-emerald-100 text-emerald-700"
                                                    }`}
                                                >
                                                    {day.availableRooms}
                                                </div>
                                                <span className="text-[10px] text-gray-500 mt-0.5">
                                                    {formatDayMonth(day.date)}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            )}

            {/* Recent bookings */}
            <div className="card-static overflow-x-auto">
                <div className="border-b border-gray-100 px-4 py-3 bg-slate-50">
                    <h2 className="text-sm font-semibold text-gray-700">Booking gần đây</h2>
                </div>
                <table className="w-full text-sm">
                    <thead className="border-b border-gray-100 bg-slate-50/60 text-xs text-gray-500">
                        <tr>
                            <th scope="col" className="px-4 py-2 text-left font-medium">Mã</th>
                            <th scope="col" className="px-4 py-2 text-left font-medium">Loại phòng</th>
                            <th scope="col" className="px-4 py-2 text-left font-medium">Thời gian</th>
                            <th scope="col" className="px-4 py-2 text-left font-medium">Trạng thái</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                        {recentBookings.map((b) => (
                            <tr key={b.id} className="hover:bg-slate-50/50">
                                <td className="px-4 py-2 font-mono text-xs text-brand-500">{b.code}</td>
                                <td className="px-4 py-2 text-gray-600">{b.roomTypeName}</td>
                                <td className="px-4 py-2 text-gray-500 text-xs">
                                    {b.checkIn} → {b.checkOut}
                                </td>
                                <td className="px-4 py-2">
                                    <span className={`badge ${STATUS_BADGE[b.status] ?? "badge-neutral"}`}>
                                        {STATUS_LABEL[b.status] ?? b.status}
                                    </span>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {recentBookings.length === 0 && (
                    <div className="py-8 text-center text-gray-500">Không có booking</div>
                )}
            </div>
        </div>
    );
}
