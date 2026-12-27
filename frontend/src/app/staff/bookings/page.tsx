"use client";

import { BookingActions } from "@/components/BookingActions";
import { useCallback, useEffect, useRef, useState } from "react";
import { adminBookingApi, bookingApi } from "@/lib/api/endpoints";
import type { BookingResponse } from "@/lib/api/types";
import { StaffHotelPicker, useStaffHotel } from "@/lib/staff/useStaffHotel";

const STATUS_BADGE: Record<string, string> = {
    PENDING_PAYMENT: "badge-warning",
    CONFIRMED: "badge-success",
    CHECKED_IN: "badge-info",
    CHECKED_OUT: "badge-neutral",
    CANCELLED: "badge-danger",
    EXPIRED: "badge-neutral",
};

const STATUS_LABEL: Record<string, string> = {
    PENDING_PAYMENT: "Chờ thanh toán",
    CONFIRMED: "Đã xác nhận",
    CHECKED_IN: "Đã nhận phòng",
    CHECKED_OUT: "Đã trả phòng",
    CANCELLED: "Đã hủy",
    EXPIRED: "Hết hạn",
};

const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export default function StaffBookingsPage() {
    const { isAdmin, hotelId, hotels, hotelError, setSelectedHotelId, ready } = useStaffHotel();
    const [bookings, setBookings] = useState<BookingResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actingId, setActingId] = useState<number | null>(null);
    const [filterStatus, setFilterStatus] = useState("");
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
        setError("");
        try {
            const data = await adminBookingApi.list({ hotelId, status: filterStatus || undefined }, "");
            if (seq === seqRef.current) setBookings(data);
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không thể tải danh sách đặt phòng.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [hotelId, filterStatus]);

    useEffect(() => {
        if (!ready) return;
        void load();
        return () => {
            seqRef.current += 1;
        };
    }, [ready, load]);

    const handleAction = async (id: number, action: "check-in" | "check-out") => {
        if (actingId !== null) return;
        setActingId(id);
        setError("");
        try {
            if (action === "check-in") await bookingApi.checkIn(id, "");
            else await bookingApi.checkOut(id, "");
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái đặt phòng.");
        } finally {
            setActingId(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-2xl font-bold text-navy-900">Danh sách đặt phòng</h1>
                <div className="flex flex-wrap items-center gap-3">
                    <StaffHotelPicker isAdmin={isAdmin} hotels={hotels} hotelId={hotelId} onChange={setSelectedHotelId} />
                    <select
                        aria-label="Lọc theo trạng thái đặt phòng"
                        className="input !w-auto"
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value)}
                    >
                        <option value="">Tất cả trạng thái</option>
                        {Object.entries(STATUS_LABEL).map(([k, v]) => (
                            <option key={k} value={k}>
                                {v}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {(error || hotelError) && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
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
                    {[...Array(5)].map((_, i) => (
                        <div key={i} className="h-16 skeleton rounded-lg" />
                    ))}
                </div>
            ) : !hotelId ? (
                <div className="card-static p-12 text-center text-gray-500">
                    {isAdmin
                        ? "Chưa có khách sạn đang hoạt động."
                        : "Tài khoản lễ tân chưa được gán khách sạn. Vui lòng liên hệ Admin."}
                </div>
            ) : (
                <div className="card-static overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="border-b border-gray-100 bg-slate-50">
                            <tr>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Mã</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Loại phòng</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Check-in</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Check-out</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Tổng tiền</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Trạng thái</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Hành động</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {bookings.map((b) => (
                                <tr key={b.id} className="hover:bg-slate-50/50">
                                    <td className="px-4 py-3 font-mono text-xs font-medium text-brand-500">{b.code}</td>
                                    <td className="px-4 py-3 text-gray-900">{b.roomTypeName}</td>
                                    <td className="px-4 py-3 text-center text-gray-600">{b.checkIn}</td>
                                    <td className="px-4 py-3 text-center text-gray-600">{b.checkOut}</td>
                                    <td className="px-4 py-3 text-right font-medium">{vndFormatter.format(b.totalPrice)}</td>
                                    <td className="px-4 py-3 text-center">
                                        <span className={`badge ${STATUS_BADGE[b.status] ?? "badge-neutral"}`}>
                                            {STATUS_LABEL[b.status] ?? b.status}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-right align-top">
                                        <div className="flex flex-col items-end gap-1">
                                            {b.status === "CONFIRMED" && (
                                                <button
                                                    type="button"
                                                    disabled={actingId !== null}
                                                    onClick={() => void handleAction(b.id, "check-in")}
                                                    className="btn-ghost btn-sm !text-emerald-600"
                                                >
                                                    {actingId === b.id ? "Đang xử lý…" : "Check-in"}
                                                </button>
                                            )}
                                            {b.status === "CHECKED_IN" && (
                                                <button
                                                    type="button"
                                                    disabled={actingId !== null}
                                                    onClick={() => void handleAction(b.id, "check-out")}
                                                    className="btn-ghost btn-sm !text-blue-600"
                                                >
                                                    {actingId === b.id ? "Đang xử lý…" : "Check-out"}
                                                </button>
                                            )}
                                            <BookingActions booking={b} onChange={load} />
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {bookings.length === 0 && (
                        <div className="py-12 text-center text-gray-500">Không có booking nào</div>
                    )}
                </div>
            )}
        </div>
    );
}
