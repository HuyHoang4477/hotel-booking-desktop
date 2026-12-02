"use client";

import { FormEvent, useState } from "react";
import { bookingApi } from "@/lib/api/endpoints";
import type { BookingResponse } from "@/lib/api/types";

const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const localDateTime = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
});

export function BookingActions({ booking, onChange }: {
    booking: BookingResponse;
    onChange: () => void | Promise<void>;
}) {
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [dates, setDates] = useState({ checkIn: booking.checkIn, checkOut: booking.checkOut });

    if (booking.status !== "PENDING_PAYMENT" && booking.status !== "CONFIRMED") {
        return booking.cancellationFee == null ? null : (
            <p className="text-sm">Phí hủy {currency.format(booking.cancellationFee)}</p>
        );
    }

    async function submit(action: () => Promise<BookingResponse | undefined>) {
        setBusy(true);
        setError("");
        try {
            if (await action()) {
                setEditing(false);
                await onChange();
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể cập nhật đặt phòng.");
        } finally {
            setBusy(false);
        }
    }

    function cancel() {
        void submit(async () => {
            const quote = await bookingApi.cancellationQuote(booking.id);
            const deadline = localDateTime.format(new Date(quote.cancelUntil));
            const message = `Hủy đơn ${booking.code}?\nPhí hủy hiện tại ${currency.format(quote.fee)}. Hạn hủy ${deadline}.`;
            if (window.confirm(message)) {
                return bookingApi.cancel(booking.id, "", quote.fee);
            }
        });
    }

    function changeDates(event: FormEvent) {
        event.preventDefault();
        void submit(() => bookingApi.changeDates(booking.id, dates));
    }

    return (
        <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
                <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => {
                    setDates({ checkIn: booking.checkIn, checkOut: booking.checkOut });
                    setError("");
                    setEditing(!editing);
                }}>{editing ? "Đóng" : "Đổi ngày"}</button>
                <button type="button" className="btn-ghost btn-sm text-red-600" disabled={busy} onClick={cancel}>
                    Hủy đặt phòng
                </button>
            </div>
            {editing && (
                <form onSubmit={changeDates} className="space-y-2 text-left">
                    <label className="label">Ngày nhận phòng
                        <input type="date" className="input" required value={dates.checkIn}
                            onChange={e => setDates({ ...dates, checkIn: e.target.value })} />
                    </label>
                    <label className="label">Ngày trả phòng
                        <input type="date" className="input" required min={dates.checkIn} value={dates.checkOut}
                            onChange={e => setDates({ ...dates, checkOut: e.target.value })} />
                    </label>
                    {booking.status === "CONFIRMED" && <p className="text-xs">Giữ nguyên số đêm của đơn đã xác nhận.</p>}
                    <button type="submit" className="btn-primary btn-sm" disabled={busy}>
                        {busy ? "Đang xử lý…" : "Lưu ngày mới"}
                    </button>
                </form>
            )}
            {error && <p role="alert" className="max-w-xs whitespace-normal text-sm text-red-600">{error}</p>}
        </div>
    );
}
