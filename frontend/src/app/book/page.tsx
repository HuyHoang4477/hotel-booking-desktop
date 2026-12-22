"use client";

import Link from "next/link";
import { sessionFetch } from "@/lib/auth/session-fetch";
import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import { roomTypeApi } from "@/lib/api/endpoints";
import type { RoomTypeResponse } from "@/lib/api/types";
import { addHotelDays, diffHotelNights, formatIsoDateVi, getHotelToday, isValidIsoDate } from "@/lib/date";
import { PageLoading, LoadingSpinner } from "@/components/LoadingSpinner";
import { useToast } from "@/components/Toast";

const priceFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

function formatPrice(price: number) {
    return priceFormatter.format(price);
}

function BookContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const { toast } = useToast();

    const today = getHotelToday();
    const rawRoomTypeId = searchParams.get("roomTypeId") || "";
    const roomTypeId = /^\d+$/.test(rawRoomTypeId) ? Number(rawRoomTypeId) : 0;
    const paramCheckIn = searchParams.get("checkIn") || "";
    const paramCheckOut = searchParams.get("checkOut") || "";
    const paramGuests = Number(searchParams.get("guestCount"));

    const [checkIn, setCheckIn] = useState(isValidIsoDate(paramCheckIn) ? paramCheckIn : "");
    const [checkOut, setCheckOut] = useState(isValidIsoDate(paramCheckOut) ? paramCheckOut : "");
    const [guestCount, setGuestCount] = useState(
        Number.isInteger(paramGuests) && paramGuests > 0 ? paramGuests : 1
    );
    const [roomType, setRoomType] = useState<RoomTypeResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [booking, setBooking] = useState(false);
    const [error, setError] = useState("");

    const nights = diffHotelNights(checkIn, checkOut);

    useEffect(() => {
        if (!Number.isSafeInteger(roomTypeId) || roomTypeId <= 0) {
            setLoading(false);
            return;
        }
        let active = true;
        setLoading(true);
        roomTypeApi
            .get(roomTypeId)
            .then((rt) => {
                if (!active) return;
                setRoomType(rt);
                setGuestCount((prev) => Math.max(1, Math.min(rt.maxOccupancy, prev || rt.standardOccupancy)));
            })
            .catch(() => {
                if (active) setError("Không tìm thấy loại phòng");
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [roomTypeId]);

    const handleCheckInChange = (next: string) => {
        setCheckIn(next);
        if (isValidIsoDate(next) && (!isValidIsoDate(checkOut) || next >= checkOut)) {
            setCheckOut(addHotelDays(next, 1));
        }
    };

    const handleHold = async () => {
        if (!roomType || booking) return;
        if (!isValidIsoDate(checkIn) || !isValidIsoDate(checkOut) || nights <= 0) {
            setError("Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.");
            return;
        }
        if (checkIn < today) {
            setError("Ngày nhận phòng không được ở trong quá khứ.");
            return;
        }
        if (guestCount < 1 || guestCount > roomType.maxOccupancy) {
            setError(`Số khách phải từ 1 đến ${roomType.maxOccupancy} người.`);
            return;
        }

        setBooking(true);
        setError("");

        try {
            const res = await sessionFetch("/api/bookings/hold", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ roomTypeId, checkIn, checkOut, guestCount }),
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(data.message || "Không thể giữ chỗ");
                return;
            }

            toast("success", "Giữ chỗ thành công! Bạn có 10 phút để thanh toán.");
            router.push(`/book/${data.id}/payment`);
        } catch {
            setError("Không thể kết nối đến server");
        } finally {
            setBooking(false);
        }
    };

    if (loading) return <PageLoading />;

    if (!roomType || !isValidIsoDate(checkIn) || !isValidIsoDate(checkOut) || nights <= 0) {
        return (
            <div className="page-container py-16 text-center space-y-4">
                <p className="text-gray-600">{error || "Thông tin đặt phòng hoặc ngày lưu trú không hợp lệ."}</p>
                <Link href="/search" className="btn-primary inline-flex">
                    Quay lại tìm phòng
                </Link>
            </div>
        );
    }

    const totalPrice = roomType.basePricePerNight * nights;

    return (
        <div className="page-container py-8">
            <h1 className="section-heading mb-8">Xác nhận đặt phòng</h1>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
                {/* Room info */}
                <div className="lg:col-span-2">
                    <div className="card-static overflow-hidden">
                        <div className="bg-gradient-to-r from-navy-800 to-navy-700 px-6 py-5">
                            <h2 className="font-heading text-xl font-bold text-white">{roomType.name}</h2>
                            <p className="mt-1 text-sm text-navy-200">{roomType.hotelName}</p>
                        </div>
                        <div className="p-6 space-y-6">
                            {roomType.description && (
                                <p className="text-sm text-gray-600">{roomType.description}</p>
                            )}
                            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                                <div className="rounded-xl bg-gray-50 p-3 text-center">
                                    <p className="text-xs text-gray-500">Nhận phòng</p>
                                    <p className="mt-1 font-semibold text-navy-800">{formatIsoDateVi(checkIn)}</p>
                                </div>
                                <div className="rounded-xl bg-gray-50 p-3 text-center">
                                    <p className="text-xs text-gray-500">Trả phòng</p>
                                    <p className="mt-1 font-semibold text-navy-800">{formatIsoDateVi(checkOut)}</p>
                                </div>
                                <div className="rounded-xl bg-gray-50 p-3 text-center">
                                    <p className="text-xs text-gray-500">Số đêm</p>
                                    <p className="mt-1 font-semibold text-navy-800">{nights}</p>
                                </div>
                                <div className="rounded-xl bg-gray-50 p-3 text-center">
                                    <p className="text-xs text-gray-500">Số khách</p>
                                    <p className="mt-1 font-semibold text-navy-800">{guestCount}</p>
                                </div>
                            </div>

                            <div className="border-t border-gray-100 pt-5">
                                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-gray-500">
                                    Điều chỉnh lịch lưu trú
                                </p>
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                    <div>
                                        <label htmlFor="book-checkin" className="label">Ngày nhận phòng</label>
                                        <input
                                            id="book-checkin"
                                            type="date"
                                            className="input"
                                            min={today}
                                            value={checkIn}
                                            onChange={(e) => handleCheckInChange(e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="book-checkout" className="label">Ngày trả phòng</label>
                                        <input
                                            id="book-checkout"
                                            type="date"
                                            className="input"
                                            min={addHotelDays(checkIn, 1)}
                                            value={checkOut}
                                            onChange={(e) => setCheckOut(e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label htmlFor="book-guests" className="label">
                                            Số khách (tối đa {roomType.maxOccupancy})
                                        </label>
                                        <input
                                            id="book-guests"
                                            type="number"
                                            className="input"
                                            min={1}
                                            max={roomType.maxOccupancy}
                                            value={guestCount}
                                            onChange={(e) =>
                                                setGuestCount(
                                                    Math.max(1, Math.min(roomType.maxOccupancy, Number(e.target.value) || 1))
                                                )
                                            }
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Price summary */}
                <div>
                    <div className="card-static sticky top-24 p-6">
                        <h3 className="text-lg font-bold text-navy-900">Chi tiết giá</h3>
                        <div className="mt-4 space-y-3">
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-500">{formatPrice(roomType.basePricePerNight)} × {nights} đêm</span>
                                <span className="font-medium">{formatPrice(totalPrice)}</span>
                            </div>
                            <div className="border-t border-gray-100 pt-3">
                                <div className="flex justify-between">
                                    <span className="text-lg font-bold text-navy-900">Tổng cộng</span>
                                    <span className="text-xl font-bold text-brand-500">{formatPrice(totalPrice)}</span>
                                </div>
                            </div>
                        </div>

                        {error && (
                            <div role="alert" className="mt-4 rounded-xl border border-danger-500/20 bg-danger-50 px-3 py-2 text-sm text-danger-600">
                                {error}
                            </div>
                        )}

                        <button type="button" onClick={handleHold} disabled={booking} className="btn-primary btn-lg mt-6 w-full">
                            {booking ? <LoadingSpinner size="sm" label="Đang giữ chỗ..." /> : "Giữ chỗ & Thanh toán"}
                        </button>

                        <p className="mt-3 text-center text-xs text-gray-500">
                            Bạn có 10 phút để hoàn tất thanh toán sau khi giữ chỗ
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function BookPage() {
    return (
        <Suspense fallback={<PageLoading />}>
            <BookContent />
        </Suspense>
    );
}
