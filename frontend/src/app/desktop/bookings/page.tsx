"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BookingActions } from "@/components/BookingActions";
import { BookingReviewPanel } from "@/components/BookingReviewPanel";
import { BookingStatusBadge } from "@/components/BookingStatusBadge";
import { bookingApi, reviewApi } from "@/lib/api/endpoints";
import type { BookingResponse, ReviewResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthContext";

const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export default function MyBookingsPage() {
    const { user, loading: sessionLoading } = useAuth();
    const [bookings, setBookings] = useState<BookingResponse[]>([]);
    const [reviewsByBooking, setReviewsByBooking] = useState<Record<number, ReviewResponse>>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        if (user?.role !== "ROLE_GUEST") {
            setLoading(false);
            return;
        }
        setLoading(true);
        setError("");
        try {
            const [bookingList, myReviewList] = await Promise.all([
                bookingApi.myBookings(""),
                reviewApi.myReviews().catch(() => [] as ReviewResponse[]),
            ]);
            setBookings(bookingList);
            const map: Record<number, ReviewResponse> = {};
            for (const r of myReviewList) {
                map[r.bookingId] = r;
            }
            setReviewsByBooking(map);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không tải được đặt phòng.");
        } finally {
            setLoading(false);
        }
    }, [user]);

    useEffect(() => {
        if (!sessionLoading) void load();
    }, [load, sessionLoading]);

    function updateReview(bookingId: number, next: ReviewResponse | null) {
        setReviewsByBooking((prev) => {
            const copy = { ...prev };
            if (next) copy[bookingId] = next;
            else delete copy[bookingId];
            return copy;
        });
    }

    return (
        <div className="desktop-bookings">
            <div className="home-section-title">
                <div>
                    <p className="eyebrow">HÀNH TRÌNH CỦA BẠN</p>
                    <h1>Đặt phòng của tôi</h1>
                </div>
                <button onClick={() => void load()} className="btn-secondary" disabled={loading}>Làm mới</button>
            </div>
            {sessionLoading || (user?.role === "ROLE_GUEST" && loading) ? (
                <div className="skeleton h-64 rounded-xl" />
            ) : !user ? (
                <div className="home-empty">
                    <p>Đăng nhập để xem các đặt phòng của bạn.</p>
                    <Link href="/login?redirectTo=/desktop/bookings">Đăng nhập</Link>
                </div>
            ) : user.role !== "ROLE_GUEST" ? (
                <div className="home-empty">Vui lòng mở danh sách đặt phòng trong không gian lễ tân hoặc quản trị.</div>
            ) : error ? (
                <div className="home-empty" role="alert">{error}</div>
            ) : bookings.length === 0 ? (
                <div className="home-empty">
                    <p>Bạn chưa có đặt phòng nào.</p>
                    <Link href="/search">Tìm phòng cho hành trình đầu tiên</Link>
                </div>
            ) : (
                <div className="my-booking-list">
                    {bookings.map((booking) => (
                        <article className="my-booking" key={booking.id}>
                            <div className="my-booking-header">
                                <span>{booking.code}</span>
                                <BookingStatusBadge status={booking.status} />
                            </div>
                            <h2>{booking.hotelName}</h2>
                            <p>{booking.roomTypeName}</p>
                            <div className="my-booking-meta">
                                <span>Nhận phòng <strong>{booking.checkIn}</strong></span>
                                <span>Trả phòng <strong>{booking.checkOut}</strong></span>
                                <span>Số khách <strong>{booking.guestCount}</strong></span>
                                <span>Tổng tiền <strong>{currency.format(booking.totalPrice)}</strong></span>
                            </div>
                            <div className="my-booking-actions flex-wrap !items-start">
                                <Link href={`/book/${booking.id}/payment`} className="btn-secondary">
                                    Chi tiết / thanh toán
                                </Link>
                                {(booking.status === "CONFIRMED" || booking.status === "CHECKED_IN") && (
                                    <Link
                                        href={`/desktop/assistant?bookingId=${booking.id}`}
                                        className="btn-primary"
                                    >
                                        ✦ Lên lịch trình &amp; hỗ trợ kỳ nghỉ
                                    </Link>
                                )}
                                <BookingActions booking={booking} onChange={load} />
                                {booking.status === "CHECKED_OUT" && (
                                    <BookingReviewPanel
                                        bookingId={booking.id}
                                        review={reviewsByBooking[booking.id] ?? null}
                                        onSaved={(next) => updateReview(booking.id, next)}
                                    />
                                )}
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </div>
    );
}
