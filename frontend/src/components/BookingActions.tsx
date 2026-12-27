"use client";

import { FormEvent, useEffect, useState } from "react";
import { bookingApi } from "@/lib/api/endpoints";
import type { BookingResponse } from "@/lib/api/types";
import { addHotelDays, formatDateTimeVi, getHotelToday, isValidIsoDate } from "@/lib/date";

const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

type QuoteState = { fee: number; freeUntil: string; cancelUntil: string };

export function BookingActions({
    booking,
    onChange,
}: {
    booking: BookingResponse;
    onChange: () => void | Promise<void>;
}) {
    const [editing, setEditing] = useState(false);
    const [quote, setQuote] = useState<QuoteState | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [dates, setDates] = useState({ checkIn: booking.checkIn, checkOut: booking.checkOut });

    useEffect(() => {
        if (!editing) {
            setDates({ checkIn: booking.checkIn, checkOut: booking.checkOut });
        }
    }, [booking.checkIn, booking.checkOut, editing]);

    if (booking.status !== "PENDING_PAYMENT" && booking.status !== "CONFIRMED") {
        return booking.cancellationFee == null ? null : (
            <p className="text-sm text-gray-600">
                Phí hủy: <strong>{currency.format(booking.cancellationFee)}</strong>
            </p>
        );
    }

    const today = getHotelToday();
    const minCheckOut = isValidIsoDate(dates.checkIn) ? addHotelDays(dates.checkIn, 1) : addHotelDays(today, 1);

    async function submit(action: () => Promise<BookingResponse | undefined>) {
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            if (await action()) {
                setEditing(false);
                setQuote(null);
                await onChange();
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật đặt phòng.");
        } finally {
            setBusy(false);
        }
    }

    async function loadCancelQuote() {
        if (busy) return;
        setBusy(true);
        setError("");
        setEditing(false);
        try {
            const q = await bookingApi.cancellationQuote(booking.id);
            setQuote(q);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể kiểm tra chính sách hủy.");
        } finally {
            setBusy(false);
        }
    }

    function confirmCancel() {
        if (!quote || busy) return;
        void submit(() => bookingApi.cancel(booking.id, "", quote.fee));
    }

    function changeDates(event: FormEvent) {
        event.preventDefault();
        if (busy) return;
        if (!isValidIsoDate(dates.checkIn) || !isValidIsoDate(dates.checkOut) || dates.checkOut <= dates.checkIn) {
            setError("Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.");
            return;
        }
        void submit(() => bookingApi.changeDates(booking.id, dates));
    }

    const estimatedRefund =
        quote && booking.status === "CONFIRMED" ? Math.max(0, booking.totalPrice - quote.fee) : 0;

    return (
        <div className="space-y-2 whitespace-normal">
            <div className="flex flex-wrap gap-1">
                <button
                    type="button"
                    className="btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => {
                        setDates({ checkIn: booking.checkIn, checkOut: booking.checkOut });
                        setQuote(null);
                        setError("");
                        setEditing(!editing);
                    }}
                >
                    {editing ? "Đóng" : "Đổi ngày"}
                </button>
                <button
                    type="button"
                    className="btn-ghost btn-sm text-red-600"
                    disabled={busy}
                    onClick={() => {
                        if (quote) setQuote(null);
                        else void loadCancelQuote();
                    }}
                >
                    {quote ? "Đóng hủy" : "Hủy đặt phòng"}
                </button>
            </div>
            {quote && (
                <div className="rounded-xl border border-red-200 bg-red-50/60 p-3.5 text-left text-xs space-y-2 max-w-md">
                    <p className="font-semibold text-red-900">Xác nhận hủy đơn {booking.code}</p>
                    <div className="space-y-1 text-gray-700">
                        {booking.status === "CONFIRMED" && quote.freeUntil && (
                            <p>
                                Hạn hủy miễn phí: <strong>{formatDateTimeVi(quote.freeUntil)}</strong>
                            </p>
                        )}
                        <p>
                            Phí hủy hiện tại:{" "}
                            <strong className={quote.fee > 0 ? "text-red-700" : "text-emerald-700"}>
                                {currency.format(quote.fee)}
                            </strong>
                        </p>
                        {booking.status === "CONFIRMED" && (
                            <p>
                                Dự kiến hoàn tiền VNPay:{" "}
                                <strong className="text-emerald-700">{currency.format(estimatedRefund)}</strong>
                            </p>
                        )}
                        {quote.cancelUntil && (
                            <p>
                                Hạn hủy cuối: <strong>{formatDateTimeVi(quote.cancelUntil)}</strong>
                            </p>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                        <button
                            type="button"
                            className="btn-sm rounded-lg bg-red-600 px-3 py-1.5 font-medium text-white hover:bg-red-700 disabled:opacity-50"
                            disabled={busy}
                            onClick={confirmCancel}
                        >
                            {busy ? "Đang hủy…" : "Xác nhận hủy"}
                        </button>
                        <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => setQuote(null)}>
                            Quay lại
                        </button>
                    </div>
                </div>
            )}
            {editing && (
                <form onSubmit={changeDates} className="space-y-2 text-left">
                    <label className="label">
                        Ngày nhận phòng
                        <input
                            type="date"
                            className="input"
                            required
                            min={today}
                            value={dates.checkIn}
                            onChange={(e) => {
                                const nextIn = e.target.value;
                                const nextOut =
                                    isValidIsoDate(nextIn) && nextIn >= dates.checkOut
                                        ? addHotelDays(nextIn, 1)
                                        : dates.checkOut;
                                setDates({ checkIn: nextIn, checkOut: nextOut });
                            }}
                        />
                    </label>
                    <label className="label">
                        Ngày trả phòng
                        <input
                            type="date"
                            className="input"
                            required
                            min={minCheckOut}
                            value={dates.checkOut}
                            onChange={(e) => setDates({ ...dates, checkOut: e.target.value })}
                        />
                    </label>
                    {booking.status === "CONFIRMED" && <p className="text-xs">Giữ nguyên số đêm của đơn đã xác nhận.</p>}
                    <button type="submit" className="btn-primary btn-sm" disabled={busy}>
                        {busy ? "Đang xử lý…" : "Lưu ngày mới"}
                    </button>
                </form>
            )}
            {error && (
                <p role="alert" className="max-w-xs whitespace-normal text-sm text-red-600">
                    {error}
                </p>
            )}
        </div>
    );
}
