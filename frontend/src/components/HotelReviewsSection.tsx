"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { bookingApi, reviewApi } from "@/lib/api/endpoints";
import type { BookingResponse, HotelReviewsResponse, ReviewResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthContext";
import { formatDateVi } from "@/lib/date";
import { StarRating } from "./StarRating";
import { BookingReviewPanel } from "./BookingReviewPanel";

export function HotelReviewsSection({ hotelId, hotelName }: { hotelId: number; hotelName: string }) {
    const { user } = useAuth();
    const [data, setData] = useState<HotelReviewsResponse | null>(null);
    const [eligibleBookings, setEligibleBookings] = useState<BookingResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [replyingId, setReplyingId] = useState<number | null>(null);
    const [replyText, setReplyText] = useState("");
    const [busy, setBusy] = useState(false);
    const reviewsSeq = useRef(0);
    const eligibleSeq = useRef(0);

    const loadReviews = useCallback(async () => {
        const seq = ++reviewsSeq.current;
        setLoading(true);
        setError("");
        try {
            const reviewsData = await reviewApi.listByHotel(hotelId);
            if (seq === reviewsSeq.current) {
                setData(reviewsData);
            }
        } catch (err) {
            if (seq === reviewsSeq.current) {
                setError(err instanceof Error ? err.message : "Không tải được đánh giá.");
            }
        } finally {
            if (seq === reviewsSeq.current) {
                setLoading(false);
            }
        }
    }, [hotelId]);

    const loadEligible = useCallback(async () => {
        const seq = ++eligibleSeq.current;
        if (user?.role !== "ROLE_GUEST") {
            setEligibleBookings([]);
            return;
        }
        try {
            const [myBookings, myReviews] = await Promise.all([
                bookingApi.myBookings("").catch(() => [] as BookingResponse[]),
                reviewApi.myReviews().catch(() => [] as ReviewResponse[]),
            ]);
            if (seq !== eligibleSeq.current) return;
            const reviewedIds = new Set(myReviews.map((r) => r.bookingId));
            setEligibleBookings(
                myBookings.filter(
                    (b) => b.status === "CHECKED_OUT" && b.hotelName === hotelName && !reviewedIds.has(b.id)
                )
            );
        } catch {
            if (seq === eligibleSeq.current) setEligibleBookings([]);
        }
    }, [hotelName, user?.role]);

    useEffect(() => {
        void loadReviews();
        return () => {
            reviewsSeq.current += 1;
        };
    }, [loadReviews]);

    useEffect(() => {
        void loadEligible();
        return () => {
            eligibleSeq.current += 1;
        };
    }, [loadEligible]);

    const canReply =
        user?.role === "ROLE_ADMIN" ||
        (user?.role === "ROLE_STAFF" && user.assignedHotelId === hotelId);

    async function handleReply(e: FormEvent, review: ReviewResponse) {
        e.preventDefault();
        if (busy) return;
        const trimmed = replyText.trim();
        if (!trimmed) {
            setError("Vui lòng nhập nội dung phản hồi.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            await reviewApi.reply(review.id, trimmed);
            setReplyingId(null);
            setReplyText("");
            await loadReviews();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể gửi phản hồi.");
        } finally {
            setBusy(false);
        }
    }

    async function handleDelete(reviewId: number) {
        if (busy || !window.confirm("Xóa đánh giá này?")) return;
        setBusy(true);
        setError("");
        try {
            await reviewApi.delete(reviewId);
            if (replyingId === reviewId) {
                setReplyingId(null);
                setReplyText("");
            }
            await Promise.all([loadReviews(), loadEligible()]);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể xóa đánh giá.");
        } finally {
            setBusy(false);
        }
    }

    const avgRating = typeof data?.averageRating === "number" && Number.isFinite(data.averageRating) ? data.averageRating : 0;
    const ratingBreakdown = data?.ratingBreakdown ?? {};

    return (
        <section className="mt-14 border-t border-gray-100 pt-10" id="reviews">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h2 className="section-heading text-2xl">Đánh giá từ khách lưu trú</h2>
                    <p className="mt-1 text-sm text-gray-500">
                        100% đánh giá xác thực từ khách đã hoàn tất lưu trú tại khách sạn
                    </p>
                </div>
                {user?.role === "ROLE_GUEST" && (
                    <Link href="/desktop/bookings" className="text-sm font-medium text-[#315b49] hover:underline">
                        Xem đặt phòng của tôi →
                    </Link>
                )}
            </div>

            {eligibleBookings.length > 0 && (
                <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-3">
                    <div>
                        <p className="text-sm font-semibold text-[#1f4b38]">
                            Bạn đã hoàn tất kỳ nghỉ tại {hotelName}!
                        </p>
                        <p className="text-xs text-gray-600">
                            Đơn <span className="font-mono font-medium">{eligibleBookings[0].code}</span> (
                            {eligibleBookings[0].roomTypeName}, {eligibleBookings[0].checkIn} →{" "}
                            {eligibleBookings[0].checkOut})
                        </p>
                    </div>
                    <BookingReviewPanel
                        bookingId={eligibleBookings[0].id}
                        review={null}
                        onSaved={() => {
                            void loadReviews();
                            void loadEligible();
                        }}
                    />
                </div>
            )}

            {error && (
                <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    {error}
                </p>
            )}

            {loading ? (
                <div className="h-40 skeleton rounded-2xl" aria-hidden="true" />
            ) : !data || data.totalReviews === 0 ? (
                <div className="rounded-2xl border border-gray-100 bg-white p-10 text-center text-gray-500">
                    <p className="font-medium text-navy-900">Chưa có đánh giá nào cho khách sạn này</p>
                    <p className="mt-1 text-sm">
                        Sau khi lễ tân xác nhận trả phòng, bạn có thể viết đánh giá ngay tại đây hoặc trong mục{" "}
                        <Link href="/desktop/bookings" className="font-medium text-[#315b49] hover:underline">
                            Đặt phòng của tôi
                        </Link>
                        .
                    </p>
                </div>
            ) : (
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
                    {/* Summary & Breakdown */}
                    <div className="card-static p-6 self-start">
                        <div className="flex items-center gap-4">
                            <div className="text-4xl font-bold text-navy-900">{avgRating.toFixed(1)}</div>
                            <div>
                                <StarRating value={avgRating} size="md" />
                                <p className="mt-1 text-xs text-gray-500">{data.totalReviews} đánh giá xác thực</p>
                            </div>
                        </div>
                        <div className="mt-5 space-y-2">
                            {[5, 4, 3, 2, 1].map((star) => {
                                const count = ratingBreakdown[String(star)] ?? 0;
                                const pct = data.totalReviews > 0 ? Math.round((count / data.totalReviews) * 100) : 0;
                                return (
                                    <div key={star} className="flex items-center gap-2 text-xs text-gray-600">
                                        <span className="w-10 font-medium">{star} sao</span>
                                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                                            <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                                        </div>
                                        <span className="w-8 text-right text-gray-500">{count}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    {/* Review List */}
                    <div className="space-y-4 lg:col-span-2">
                        {data.reviews.map((review) => {
                            const canDelete = user?.role === "ROLE_ADMIN" || user?.userId === review.userId;
                            return (
                                <article key={review.id} className="card-static p-5 space-y-3">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                            <p className="font-semibold text-navy-900">{review.guestName}</p>
                                            <p className="text-xs text-gray-500">
                                                Phòng {review.roomTypeName} · {formatDateVi(review.createdAt)}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <StarRating value={review.rating} size="sm" />
                                            <span className="text-xs font-semibold text-navy-800">{review.rating}/5</span>
                                        </div>
                                    </div>

                                    {review.comment && (
                                        <p className="text-sm leading-relaxed text-gray-700 whitespace-pre-line">
                                            {review.comment}
                                        </p>
                                    )}

                                    {review.hotelReply && (
                                        <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3.5 text-sm">
                                            <p className="text-xs font-semibold text-[#1f4b38]">
                                                Phản hồi từ khách sạn
                                                {review.repliedByName ? ` · ${review.repliedByName}` : ""}
                                            </p>
                                            <p className="mt-1 text-gray-700 whitespace-pre-line">{review.hotelReply}</p>
                                        </div>
                                    )}

                                    {(canReply || canDelete) && (
                                        <div className="flex flex-wrap items-center gap-2 pt-1">
                                            {canReply && (
                                                <button
                                                    type="button"
                                                    className="btn-ghost btn-sm text-xs"
                                                    disabled={busy}
                                                    onClick={() => {
                                                        setError("");
                                                        setReplyingId(replyingId === review.id ? null : review.id);
                                                        setReplyText(review.hotelReply ?? "");
                                                    }}
                                                >
                                                    {review.hotelReply ? "Sửa phản hồi" : "Phản hồi"}
                                                </button>
                                            )}
                                            {canDelete && (
                                                <button
                                                    type="button"
                                                    className="btn-ghost btn-sm text-xs text-red-600"
                                                    disabled={busy}
                                                    onClick={() => void handleDelete(review.id)}
                                                >
                                                    Xóa
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    {replyingId === review.id && (
                                        <form onSubmit={(e) => void handleReply(e, review)} className="space-y-2 pt-2">
                                            <textarea
                                                aria-label="Nội dung phản hồi của khách sạn"
                                                className="input min-h-[72px] text-sm"
                                                maxLength={1000}
                                                required
                                                placeholder="Nhập phản hồi của khách sạn…"
                                                value={replyText}
                                                onChange={(e) => setReplyText(e.target.value)}
                                            />
                                            <div className="flex gap-2">
                                                <button type="submit" className="btn-primary btn-sm" disabled={busy}>
                                                    {busy ? "Đang gửi…" : "Lưu phản hồi"}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn-ghost btn-sm"
                                                    disabled={busy}
                                                    onClick={() => setReplyingId(null)}
                                                >
                                                    Hủy
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                </div>
            )}
        </section>
    );
}
