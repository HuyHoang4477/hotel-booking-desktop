"use client";

import { FormEvent, useState } from "react";
import { reviewApi } from "@/lib/api/endpoints";
import type { ReviewResponse } from "@/lib/api/types";
import { StarRating } from "./StarRating";

export function BookingReviewPanel({
    bookingId,
    review,
    onSaved,
}: {
    bookingId: number;
    review: ReviewResponse | null;
    onSaved: (next: ReviewResponse | null) => void;
}) {
    const [open, setOpen] = useState(false);
    const [rating, setRating] = useState<number>(review?.rating ?? 5);
    const [comment, setComment] = useState<string>(review?.comment ?? "");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    function openForm() {
        setRating(review?.rating ?? 5);
        setComment(review?.comment ?? "");
        setError("");
        setOpen(true);
    }

    async function handleSubmit(e: FormEvent) {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError("");
        try {
            const trimmed = comment.trim();
            const saved = review
                ? await reviewApi.update(review.id, { rating, comment: trimmed })
                : await reviewApi.create({ bookingId, rating, comment: trimmed });
            onSaved(saved);
            setOpen(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể lưu đánh giá.");
        } finally {
            setBusy(false);
        }
    }

    async function handleDelete() {
        if (busy || !review || !window.confirm("Bạn chắc chắn muốn xóa đánh giá này?")) return;
        setBusy(true);
        setError("");
        try {
            await reviewApi.delete(review.id);
            onSaved(null);
            setOpen(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể xóa đánh giá.");
        } finally {
            setBusy(false);
        }
    }

    if (open) {
        return (
            <form
                onSubmit={(e) => void handleSubmit(e)}
                className="mt-3 w-full rounded-xl border border-emerald-100 bg-emerald-50/40 p-4 space-y-3 text-left"
            >
                <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-navy-900">
                        {review ? "Chỉnh sửa đánh giá của bạn" : "Đánh giá kỳ nghỉ của bạn"}
                    </span>
                    <StarRating value={rating} onChange={setRating} size="md" />
                </div>
                <textarea
                    aria-label="Nội dung đánh giá kỳ nghỉ"
                    className="input min-h-[84px] text-sm"
                    maxLength={1000}
                    placeholder="Chia sẻ trải nghiệm về phòng, dịch vụ, vệ sinh, vị trí… (không bắt buộc)"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                />
                {error && (
                    <p role="alert" className="text-xs text-red-600">
                        {error}
                    </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                    <button type="submit" className="btn-primary btn-sm" disabled={busy}>
                        {busy ? "Đang lưu…" : review ? "Cập nhật đánh giá" : "Gửi đánh giá"}
                    </button>
                    <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => setOpen(false)}>
                        Đóng
                    </button>
                </div>
            </form>
        );
    }

    if (review) {
        return (
            <div className="mt-3 w-full rounded-xl border border-amber-100 bg-amber-50/40 p-3.5 text-left space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <StarRating value={review.rating} size="sm" />
                        <span className="text-xs font-semibold text-amber-800">
                            Đánh giá của bạn ({review.rating}/5)
                        </span>
                    </div>
                    <div className="flex items-center gap-1">
                        <button type="button" className="btn-ghost btn-sm text-xs" disabled={busy} onClick={openForm}>
                            Chỉnh sửa
                        </button>
                        <button
                            type="button"
                            className="btn-ghost btn-sm text-xs text-red-600"
                            disabled={busy}
                            onClick={() => void handleDelete()}
                        >
                            Xóa
                        </button>
                    </div>
                </div>
                {review.comment && <p className="text-sm text-gray-700 whitespace-pre-line">{review.comment}</p>}
                {review.hotelReply && (
                    <div className="mt-2 rounded-lg border border-emerald-100 bg-white p-2.5 text-xs text-gray-700">
                        <span className="font-semibold text-[#1f4b38]">Phản hồi từ khách sạn:</span>{" "}
                        {review.hotelReply}
                    </div>
                )}
                {error && (
                    <p role="alert" className="text-xs text-red-600">
                        {error}
                    </p>
                )}
            </div>
        );
    }

    return (
        <button type="button" className="btn-secondary btn-sm" onClick={openForm}>
            <span aria-hidden="true">★</span> Viết đánh giá
        </button>
    );
}
