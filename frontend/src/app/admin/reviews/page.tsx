"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { hotelApi, reviewApi } from "@/lib/api/endpoints";
import type { HotelResponse, ReviewResponse } from "@/lib/api/types";
import { formatDateTimeVi } from "@/lib/date";
import { StarRating } from "@/components/StarRating";

export default function AdminReviewsPage() {
    const [reviews, setReviews] = useState<ReviewResponse[]>([]);
    const [hotels, setHotels] = useState<HotelResponse[]>([]);
    const [hotelId, setHotelId] = useState<string>("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [replyingId, setReplyingId] = useState<number | null>(null);
    const [replyText, setReplyText] = useState("");
    const [saving, setSaving] = useState(false);
    const seqRef = useRef(0);

    useEffect(() => {
        let active = true;
        hotelApi
            .list()
            .then((hotelList) => {
                if (active) setHotels(hotelList);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);

    const load = useCallback(async (selectedHotelId?: number) => {
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        try {
            const list = await reviewApi.listAdmin(selectedHotelId);
            if (seq === seqRef.current) setReviews(list);
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không tải được danh sách đánh giá.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load(hotelId ? Number(hotelId) : undefined);
        return () => {
            seqRef.current += 1;
        };
    }, [hotelId, load]);

    async function submitReply(e: FormEvent, id: number) {
        e.preventDefault();
        if (saving) return;
        const trimmed = replyText.trim();
        if (!trimmed) {
            setError("Vui lòng nhập nội dung phản hồi.");
            return;
        }
        setSaving(true);
        setError("");
        try {
            const updated = await reviewApi.reply(id, trimmed);
            setReviews((prev) => prev.map((r) => (r.id === id ? updated : r)));
            setReplyingId(null);
            setReplyText("");
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể gửi phản hồi.");
        } finally {
            setSaving(false);
        }
    }

    async function remove(id: number) {
        if (saving || !window.confirm("Bạn chắc chắn muốn xóa đánh giá này?")) return;
        setSaving(true);
        setError("");
        try {
            await reviewApi.delete(id);
            setReviews((prev) => prev.filter((r) => r.id !== id));
            if (replyingId === id) {
                setReplyingId(null);
                setReplyText("");
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể xóa đánh giá.");
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Quản lý Đánh giá</h1>
                    <p className="mt-1 text-sm text-gray-500">
                        {loading ? "Đang tải…" : `${reviews.length} đánh giá từ khách lưu trú`}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        className="input text-sm"
                        value={hotelId}
                        onChange={(e) => setHotelId(e.target.value)}
                        aria-label="Lọc theo khách sạn"
                    >
                        <option value="">Tất cả khách sạn</option>
                        {hotels.map((h) => (
                            <option key={h.id} value={h.id}>
                                {h.name}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={() => void load(hotelId ? Number(hotelId) : undefined)}
                        disabled={loading || saving}
                        className="btn-secondary"
                    >
                        Làm mới
                    </button>
                </div>
            </div>

            {error && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {error}
                </p>
            )}

            {loading ? (
                <div className="space-y-3" aria-hidden="true">
                    {[...Array(4)].map((_, i) => (
                        <div key={i} className="h-24 skeleton rounded-lg" />
                    ))}
                </div>
            ) : reviews.length === 0 ? (
                <div className="card-static py-12 text-center text-gray-500">Chưa có đánh giá nào</div>
            ) : (
                <div className="space-y-4">
                    {reviews.map((r) => (
                        <article key={r.id} className="card-static p-5 space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                    <p className="font-semibold text-navy-900">
                                        {r.hotelName} · <span className="font-normal text-gray-600">{r.roomTypeName}</span>
                                    </p>
                                    <p className="text-xs text-gray-500">
                                        {r.guestName} · Mã đơn <span className="font-mono">{r.bookingCode}</span> ·{" "}
                                        {formatDateTimeVi(r.createdAt)}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <StarRating value={r.rating} size="sm" />
                                    <span className="text-xs font-semibold">{r.rating}/5</span>
                                </div>
                            </div>
                            {r.comment && <p className="text-sm text-gray-700 whitespace-pre-line">{r.comment}</p>}
                            {r.hotelReply && (
                                <div className="rounded-lg border border-emerald-100 bg-emerald-50/50 p-3 text-sm">
                                    <p className="text-xs font-semibold text-[#1f4b38]">
                                        Phản hồi{r.repliedByName ? ` (${r.repliedByName})` : ""}
                                    </p>
                                    <p className="mt-1 text-gray-700 whitespace-pre-line">{r.hotelReply}</p>
                                </div>
                            )}
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    className="btn-ghost btn-sm"
                                    disabled={saving}
                                    onClick={() => {
                                        setError("");
                                        setReplyingId(replyingId === r.id ? null : r.id);
                                        setReplyText(r.hotelReply ?? "");
                                    }}
                                >
                                    {r.hotelReply ? "Sửa phản hồi" : "Phản hồi"}
                                </button>
                                <button
                                    type="button"
                                    className="btn-ghost btn-sm text-red-600"
                                    disabled={saving}
                                    onClick={() => void remove(r.id)}
                                >
                                    Xóa đánh giá
                                </button>
                            </div>
                            {replyingId === r.id && (
                                <form onSubmit={(e) => void submitReply(e, r.id)} className="space-y-2 pt-1">
                                    <textarea
                                        aria-label="Nội dung phản hồi đánh giá"
                                        className="input min-h-[72px] text-sm"
                                        maxLength={1000}
                                        required
                                        placeholder="Nhập phản hồi của khách sạn…"
                                        value={replyText}
                                        onChange={(e) => setReplyText(e.target.value)}
                                    />
                                    <div className="flex gap-2">
                                        <button type="submit" className="btn-primary btn-sm" disabled={saving}>
                                            {saving ? "Đang lưu…" : "Lưu phản hồi"}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn-ghost btn-sm"
                                            disabled={saving}
                                            onClick={() => setReplyingId(null)}
                                        >
                                            Đóng
                                        </button>
                                    </div>
                                </form>
                            )}
                        </article>
                    ))}
                </div>
            )}
        </div>
    );
}
