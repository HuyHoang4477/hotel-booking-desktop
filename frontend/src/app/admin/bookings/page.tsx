"use client";

import { BookingActions } from "@/components/BookingActions";
import { useCallback, useEffect, useRef, useState } from "react";
import { adminBookingApi, bookingApi, hotelApi } from "@/lib/api/endpoints";
import type { BookingResponse, HotelResponse } from "@/lib/api/types";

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

export default function AdminBookingsPage() {
    const [bookings, setBookings] = useState<BookingResponse[]>([]);
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actingId, setActingId] = useState<number | null>(null);
    const [filterHotelId, setFilterHotelId] = useState<number | undefined>();
    const [filterStatus, setFilterStatus] = useState("");
    const seqRef = useRef(0);

    useEffect(() => {
        let active = true;
        hotelApi
            .list()
            .then((hData) => {
                if (active) setHotels(hData);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);

    const load = useCallback(async () => {
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        try {
            const bData = await adminBookingApi.list(
                { hotelId: filterHotelId, status: filterStatus || undefined },
                ""
            );
            if (seq === seqRef.current) setBookings(bData);
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không thể tải danh sách đặt phòng.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, [filterHotelId, filterStatus]);

    useEffect(() => {
        void load();
        return () => {
            seqRef.current += 1;
        };
    }, [load]);

    const handleAction = async (bookingId: number, action: "check-in" | "check-out") => {
        if (actingId !== null) return;
        setActingId(bookingId);
        setError("");
        try {
            if (action === "check-in") await bookingApi.checkIn(bookingId, "");
            else await bookingApi.checkOut(bookingId, "");
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái đặt phòng.");
        } finally {
            setActingId(null);
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-navy-900">Quản lý Đặt phòng</h1>
                <p className="mt-1 text-sm text-gray-500">{loading ? "Đang tải…" : `${bookings.length} booking`}</p>
            </div>

            <div className="flex flex-wrap gap-3">
                <select
                    aria-label="Lọc theo khách sạn"
                    className="input !w-auto"
                    value={filterHotelId ?? ""}
                    onChange={(e) => setFilterHotelId(e.target.value ? Number(e.target.value) : undefined)}
                >
                    <option value="">Tất cả khách sạn</option>
                    {hotels.map((h) => (
                        <option key={h.id} value={h.id}>
                            {h.name}
                        </option>
                    ))}
                </select>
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

            {error && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <span>{error}</span>
                    <button type="button" onClick={() => void load()} className="btn-secondary btn-sm">
                        Thử lại
                    </button>
                </div>
            )}

            {loading ? (
                <div className="space-y-3" aria-hidden="true">
                    {[...Array(5)].map((_, i) => (
                        <div key={i} className="h-16 skeleton rounded-lg" />
                    ))}
                </div>
            ) : (
                <div className="card-static overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="border-b border-gray-100 bg-slate-50">
                            <tr>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Mã</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Khách sạn</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Loại phòng</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Check-in</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Check-out</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Khách</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Tổng tiền</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Trạng thái</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Hành động</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {bookings.map((b) => (
                                <tr key={b.id} className="transition-colors hover:bg-slate-50/50">
                                    <td className="px-4 py-3 font-mono text-xs font-medium text-brand-500">{b.code}</td>
                                    <td className="px-4 py-3 text-gray-600">{b.hotelName}</td>
                                    <td className="px-4 py-3 text-gray-900">{b.roomTypeName}</td>
                                    <td className="px-4 py-3 text-center text-gray-600">{b.checkIn}</td>
                                    <td className="px-4 py-3 text-center text-gray-600">{b.checkOut}</td>
                                    <td className="px-4 py-3 text-center">{b.guestCount}</td>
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
