"use client";

import { adminDashboardApi, adminBookingApi } from "@/lib/api/endpoints";
import { useEffect, useState } from "react";
import type { DashboardTimelineResponse, BookingResponse } from "@/lib/api/types";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

export default function StaffDashboardPage() {
    const { isAdmin, hotelId, hotels, setSelectedHotelId, ready } = useStaffHotel();
    const [timeline, setTimeline] = useState<DashboardTimelineResponse | null>(null);
    const [recentBookings, setRecentBookings] = useState<BookingResponse[]>([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!ready) return;
        if (!hotelId) { setLoading(false); return; }
        let active = true;
        setLoading(true);
        const token = ""; // HttpOnly session is attached by the Next.js API proxy.
        const today = new Date().toISOString().slice(0, 10);
        const future = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

        Promise.all([
            adminDashboardApi.timeline({ hotelId, from: today, to: future }, token),
            adminBookingApi.list({ hotelId }, token),
        ]).then(([tl, bk]) => {
            if (!active) return;
            setTimeline(tl);
            setRecentBookings(bk.slice(0, 10));
        }).catch(err => console.error(err))
        .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [ready, hotelId]);

    if (!ready) return <div className="space-y-4">{[...Array(4)].map((_, i) => <div key={i} className="h-20 skeleton rounded-lg" />)}</div>;

    if (!hotelId) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <div className="card-static p-8 text-center">
                    <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#ede1c8] bg-[#faf5ea] text-[#8d6d3b]">
                        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9" /><path d="M12 8v4.5M12 16h.01" />
                        </svg>
                    </div>
                    <h2 className="text-lg font-semibold text-gray-900">Chưa được gán khách sạn</h2>
                    <p className="mt-2 text-sm text-gray-500">Vui lòng liên hệ Admin để được gán khách sạn phụ trách tại mục Người dùng.</p>
                </div>
            </div>
        );
    }

    if (loading) return <div className="space-y-4">{[...Array(4)].map((_, i) => <div key={i} className="h-20 skeleton rounded-lg" />)}</div>;

    const STATUS_LABEL: Record<string, string> = {
        PENDING_PAYMENT: "Chờ TT", CONFIRMED: "Xác nhận", CHECKED_IN: "Đã nhận", CHECKED_OUT: "Đã trả", CANCELLED: "Hủy", EXPIRED: "Hết hạn",
    };
    const STATUS_BADGE: Record<string, string> = {
        PENDING_PAYMENT: "badge-warning", CONFIRMED: "badge-success", CHECKED_IN: "badge-info", CHECKED_OUT: "badge-neutral", CANCELLED: "badge-danger", EXPIRED: "badge-neutral",
    };

    return (
        <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Tổng quan lễ tân</h1>
                    <p className="mt-1 text-sm text-gray-500">{timeline?.hotelName} — 14 ngày tới</p>
                </div>
                <StaffHotelPicker isAdmin={isAdmin} hotels={hotels} hotelId={hotelId} onChange={setSelectedHotelId} />
            </div>

            {/* Timeline */}
            {timeline && timeline.roomTypes.length > 0 && (
                <div className="card-static overflow-x-auto p-4">
                    <h2 className="mb-4 text-lg font-semibold">Tình trạng phòng</h2>
                    {timeline.roomTypes.map(rt => (
                        <div key={rt.roomTypeId} className="mb-4">
                            <p className="text-sm font-medium text-gray-700 mb-2">{rt.roomTypeName}</p>
                            <div className="flex gap-1">
                                {rt.days.map(day => {
                                    const pct = day.totalRooms > 0 ? (day.bookedRooms / day.totalRooms) * 100 : 0;
                                    return (
                                        <div key={day.date} className="flex flex-col items-center" title={`${day.date}: ${day.availableRooms}/${day.totalRooms} trống`}>
                                            <div className={`h-8 w-8 rounded text-[9px] font-bold flex items-center justify-center ${
                                                pct >= 100 ? "bg-red-500 text-white" : pct >= 70 ? "bg-amber-400 text-white" : "bg-emerald-100 text-emerald-700"
                                            }`}>
                                                {day.availableRooms}
                                            </div>
                                            <span className="text-[9px] text-gray-400 mt-0.5">{new Date(day.date).getDate()}/{new Date(day.date).getMonth() + 1}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Recent bookings */}
            <div className="card-static overflow-hidden">
                <div className="border-b border-gray-100 px-4 py-3 bg-slate-50">
                    <h2 className="text-sm font-semibold text-gray-700">Booking gần đây</h2>
                </div>
                <table className="w-full text-sm">
                    <tbody className="divide-y divide-gray-50">
                        {recentBookings.map(b => (
                            <tr key={b.id} className="hover:bg-slate-50/50">
                                <td className="px-4 py-2 font-mono text-xs text-brand-500">{b.code}</td>
                                <td className="px-4 py-2 text-gray-600">{b.roomTypeName}</td>
                                <td className="px-4 py-2 text-gray-500 text-xs">{b.checkIn} → {b.checkOut}</td>
                                <td className="px-4 py-2"><span className={`badge ${STATUS_BADGE[b.status]}`}>{STATUS_LABEL[b.status]}</span></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                {recentBookings.length === 0 && <div className="py-8 text-center text-gray-400">Không có booking</div>}
            </div>
        </div>
    );
}
