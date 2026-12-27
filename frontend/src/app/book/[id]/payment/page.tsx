"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useState } from "react";
import { bookingApi, paymentApi, reviewApi } from "@/lib/api/endpoints";
import type { BookingResponse, PaymentResponse, ReviewResponse } from "@/lib/api/types";
import { RefundSummary } from "@/components/RefundSummary";
import { BookingStatusBadge } from "@/components/BookingStatusBadge";
import { BookingActions } from "@/components/BookingActions";
import { BookingReviewPanel } from "@/components/BookingReviewPanel";
import { CountdownTimer } from "@/components/CountdownTimer";
import { useAuth } from "@/lib/auth/AuthContext";

const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const formatVND = (v: number) => vndFormatter.format(v);

export default function PaymentPage({ params }: { params: Promise<{ id: string }> }) {
    const rawId = use(params).id;
    const id = /^\d+$/.test(rawId) ? Number(rawId) : 0;
    const { user } = useAuth();
    const [booking, setBooking] = useState<BookingResponse | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [expired, setExpired] = useState(false);
    const [opened, setOpened] = useState(false);
    const [refunds, setRefunds] = useState<PaymentResponse[]>([]);
    const [review, setReview] = useState<ReviewResponse | null>(null);

    const fetchDetails = useCallback(async () => {
        const data = await bookingApi.get(id, "");
        const payments = ["CANCELLED", "EXPIRED", "CONFIRMED", "CHECKED_IN", "CHECKED_OUT"].includes(data.status)
            ? await paymentApi.listForBooking(id)
            : [];
        const existingReview =
            data.status === "CHECKED_OUT" ? await reviewApi.getByBooking(id).catch(() => null) : null;
        return {
            data,
            refunds: payments.filter((payment) => payment.refundStatus),
            review: existingReview ?? null,
        };
    }, [id]);

    const applyDetails = useCallback((details: { data: BookingResponse; refunds: PaymentResponse[]; review: ReviewResponse | null }) => {
        setBooking(details.data);
        setRefunds(details.refunds);
        setReview(details.review);
        const holdTime = details.data.holdExpiresAt ? Date.parse(details.data.holdExpiresAt) : NaN;
        setExpired(!Number.isNaN(holdTime) && holdTime <= Date.now());
        setError("");
    }, []);

    const refresh = useCallback(async () => {
        if (!Number.isSafeInteger(id) || id <= 0) return;
        try {
            const details = await fetchDetails();
            applyDetails(details);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể tải đặt phòng.");
        }
    }, [id, fetchDetails, applyDetails]);

    const handleExpired = useCallback(() => {
        setExpired(true);
        void refresh();
    }, [refresh]);

    useEffect(() => {
        if (!Number.isSafeInteger(id) || id <= 0) {
            setError("Mã đặt phòng không hợp lệ");
            return;
        }
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let running = false;
        const deadline = Date.now() + 11 * 60 * 1000;

        const load = async () => {
            if (!active || running) return;
            running = true;
            if (timer) clearTimeout(timer);
            try {
                const details = await fetchDetails();
                if (active) {
                    applyDetails(details);
                    const hasPendingRefund = details.refunds.some(
                        (p) => p.refundStatus === "PENDING" || p.refundStatus === "PROCESSING"
                    );
                    if (details.data.status !== "PENDING_PAYMENT" && !hasPendingRefund) return;
                }
            } catch (err) {
                if (active) setError(err instanceof Error ? err.message : "Không thể tải đặt phòng.");
            } finally {
                running = false;
            }
            if (active && Date.now() < deadline) {
                timer = setTimeout(() => {
                    if (document.visibilityState === "visible") void load();
                    else timer = setTimeout(() => void load(), 15000);
                }, 10000);
            }
        };

        const focus = () => {
            if (document.visibilityState === "visible" && Date.now() < deadline) void load();
        };

        void load();
        window.addEventListener("focus", focus);
        document.addEventListener("visibilitychange", focus);
        return () => {
            active = false;
            if (timer) clearTimeout(timer);
            window.removeEventListener("focus", focus);
            document.removeEventListener("visibilitychange", focus);
        };
    }, [id, fetchDetails, applyDetails]);

    const pay = async () => {
        setBusy(true);
        setError("");
        try {
            const payment = await paymentApi.create(id, "");
            const url = new URL(payment.paymentUrl);
            if (
                url.protocol !== "https:" ||
                !["sandbox.vnpayment.vn", "pay.vnpay.vn"].includes(url.hostname) ||
                url.username ||
                url.password
            ) {
                throw new Error("Địa chỉ thanh toán không hợp lệ.");
            }
            if (window.desktop) {
                await window.desktop.openPayment(url.href);
                setOpened(true);
            } else {
                window.location.assign(url.href);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể tạo thanh toán.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="page-container py-10">
            <div className="card-static mx-auto max-w-2xl p-8">
                <p className="eyebrow">HÀNH TRÌNH CỦA BẠN</p>
                <h1 className="font-heading text-3xl text-navy-900">Chi tiết đặt phòng</h1>
                {error && (
                    <p role="alert" className="my-4 rounded-lg bg-red-50 p-4 text-sm text-red-700">
                        {error}
                    </p>
                )}
                {!booking && !error && <p className="mt-6 text-gray-500">Đang tải đặt phòng…</p>}
                {booking && (
                    <div className="mt-7 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-5">
                            <span className="font-mono text-sm">{booking.code}</span>
                            <BookingStatusBadge status={booking.status} />
                        </div>

                        {booking.status === "PENDING_PAYMENT" && booking.holdExpiresAt && !expired && (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
                                <span className="text-sm font-medium text-amber-900">Thời gian giữ chỗ còn lại</span>
                                <CountdownTimer expiresAt={booking.holdExpiresAt} onExpired={handleExpired} />
                            </div>
                        )}

                        <div>
                            <h2 className="text-xl font-semibold">{booking.hotelName}</h2>
                            <p className="mt-2 text-gray-500">{booking.roomTypeName}</p>
                        </div>
                        <div className="grid grid-cols-3 gap-4 rounded-lg bg-slate-50 p-5 text-sm">
                            <div>
                                <p className="text-gray-500">Nhận phòng</p>
                                <strong>{booking.checkIn}</strong>
                            </div>
                            <div>
                                <p className="text-gray-500">Trả phòng</p>
                                <strong>{booking.checkOut}</strong>
                            </div>
                            <div>
                                <p className="text-gray-500">Số khách</p>
                                <strong>{booking.guestCount}</strong>
                            </div>
                        </div>
                        <div className="flex items-center justify-between">
                            <span>Tổng tiền</span>
                            <strong className="text-2xl">{formatVND(booking.totalPrice)}</strong>
                        </div>
                        {booking.cancellationFee != null && (
                            <div className="flex items-center justify-between text-sm text-gray-600">
                                <span>Phí hủy đã áp dụng</span>
                                <strong>{formatVND(booking.cancellationFee)}</strong>
                            </div>
                        )}
                        {refunds.length > 0 && (
                            <div className="space-y-2 rounded-lg border border-blue-100 bg-blue-50/50 p-4">
                                <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">
                                    Trạng thái hoàn tiền VNPay
                                </p>
                                {refunds.map((payment) => (
                                    <RefundSummary key={payment.id} payment={payment} />
                                ))}
                            </div>
                        )}
                        {expired && booking.status === "PENDING_PAYMENT" && (
                            <p className="text-sm text-amber-700">
                                Thời gian giữ phòng đã hết. Vui lòng tìm phòng và đặt lại.
                            </p>
                        )}
                        {opened && booking.status === "PENDING_PAYMENT" && (
                            <p className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">
                                VNPay đã mở trong cửa sổ thanh toán. Sau khi thanh toán, quay lại ứng dụng để xem trạng thái.
                            </p>
                        )}
                        {(booking.status === "CONFIRMED" || booking.status === "CHECKED_IN") && (
                            <div className="rounded-xl border border-[#cde0c6] bg-[#f4f9f1] p-4 flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wider text-[#2f5b47]">
                                        ✦ Your trip is confirmed! · Trợ lý AI sau đặt phòng
                                    </p>
                                    <p className="mt-1 text-sm text-navy-900">
                                        AI tự động đề xuất lịch trình từng ngày, địa điểm ăn uống phù hợp ngân sách &amp; thời gian di chuyển từ {booking.hotelName}.
                                    </p>
                                </div>
                                <Link
                                    href={`/desktop/assistant?bookingId=${booking.id}`}
                                    className="btn-primary shrink-0"
                                >
                                    ✦ Xem lịch trình AI đề xuất →
                                </Link>
                            </div>
                        )}
                        <div className="flex flex-wrap items-start gap-3">
                            {booking.status === "PENDING_PAYMENT" && (
                                <button
                                    type="button"
                                    className="btn-primary"
                                    disabled={busy || expired}
                                    onClick={() => void pay()}
                                >
                                    {busy ? "Đang xử lý…" : "Thanh toán qua VNPay"}
                                </button>
                            )}
                            <button type="button" className="btn-secondary" onClick={() => void refresh()}>
                                Cập nhật trạng thái
                            </button>
                            <Link href="/desktop/bookings" className="btn-ghost">
                                Đặt phòng của tôi
                            </Link>
                        </div>
                        {(booking.status === "PENDING_PAYMENT" || booking.status === "CONFIRMED") && (
                            <div className="border-t pt-4">
                                <BookingActions booking={booking} onChange={refresh} />
                            </div>
                        )}
                        {booking.status === "CHECKED_OUT" && user?.role === "ROLE_GUEST" && (
                            <div className="border-t pt-4">
                                <BookingReviewPanel bookingId={booking.id} review={review} onSaved={setReview} />
                            </div>
                        )}
                        <p className="text-xs leading-relaxed text-gray-500">
                            Kết quả chính thức được xác nhận bởi máy chủ sau thông báo IPN từ VNPay. Chính sách hủy miễn phí áp dụng trước giờ nhận phòng theo quy định khách sạn; tiền hoàn sẽ được xử lý tự động về tài khoản VNPay gốc.
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}
