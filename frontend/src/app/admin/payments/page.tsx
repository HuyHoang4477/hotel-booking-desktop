"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { adminPaymentApi } from "@/lib/api/endpoints";
import { RefundSummary } from "@/components/RefundSummary";
import type { PaymentResponse } from "@/lib/api/types";
import { formatDateTimeVi } from "@/lib/date";

const METHOD_LABELS: Record<string, string> = { VNPAY: "VNPay", MOMO: "MoMo", CASH: "Tiền mặt" };
const STATUS_BADGE: Record<string, string> = {
    PENDING: "badge-warning",
    SUCCESS: "badge-success",
    FAILED: "badge-danger",
    REFUNDED: "badge-info",
};
const STATUS_LABELS: Record<string, string> = {
    PENDING: "Chờ xử lý",
    SUCCESS: "Thành công",
    FAILED: "Thất bại",
    REFUNDED: "Hoàn tiền",
};
const vndFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

type RefundFilter = "ALL" | "REVIEW" | "IN_PROGRESS" | "SUCCEEDED";

export default function AdminPaymentsPage() {
    const [payments, setPayments] = useState<PaymentResponse[]>([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState<RefundFilter>("ALL");
    const [error, setError] = useState("");
    const [editingId, setEditingId] = useState<number | null>(null);
    const [savingId, setSavingId] = useState<number | null>(null);
    const seqRef = useRef(0);

    const load = useCallback(async () => {
        const seq = ++seqRef.current;
        setLoading(true);
        setError("");
        setEditingId(null);
        try {
            const list = await adminPaymentApi.list("");
            if (seq === seqRef.current) setPayments(list);
        } catch (err) {
            if (seq === seqRef.current) {
                setError(err instanceof Error ? err.message : "Không thể tải giao dịch.");
            }
        } finally {
            if (seq === seqRef.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
        return () => {
            seqRef.current += 1;
        };
    }, [load]);

    async function reconcile(event: FormEvent<HTMLFormElement>, payment: PaymentResponse) {
        event.preventDefault();
        if (savingId !== null) return;
        const fields = new FormData(event.currentTarget);
        const amount = Number(fields.get("amount"));
        const reference = String(fields.get("reference") ?? "").trim();
        if (!Number.isFinite(amount) || amount <= 0 || amount > payment.amount) {
            setError(`Số tiền hoàn phải lớn hơn 0 và không vượt quá ${vndFormatter.format(payment.amount)}.`);
            return;
        }
        if (!/^[0-9]{1,15}$/.test(reference)) {
            setError("Mã hoàn tiền VNPay phải gồm 1 đến 15 chữ số.");
            return;
        }
        setSavingId(payment.id);
        setError("");
        try {
            const updated = await adminPaymentApi.reconcileRefund(payment.id, amount, reference);
            setPayments((current) => current.map((item) => (item.id === payment.id ? updated : item)));
            setEditingId(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể ghi nhận đối soát.");
        } finally {
            setSavingId(null);
        }
    }

    async function retry(id: number) {
        if (savingId !== null) return;
        if (!window.confirm("Đưa giao dịch này vào hàng đợi thử gọi API hoàn tiền VNPay lại?")) return;
        setSavingId(id);
        setError("");
        try {
            const updated = await adminPaymentApi.retryRefund(id);
            setPayments((current) => current.map((payment) => (payment.id === id ? updated : payment)));
            setEditingId(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Không thể thử hoàn tiền lại.");
        } finally {
            setSavingId(null);
        }
    }

    const reviewCount = useMemo(() => payments.filter((p) => p.refundStatus === "REVIEW").length, [payments]);

    const visiblePayments = useMemo(() => {
        if (filter === "REVIEW") return payments.filter((p) => p.refundStatus === "REVIEW");
        if (filter === "IN_PROGRESS") {
            return payments.filter((p) => p.refundStatus === "PENDING" || p.refundStatus === "PROCESSING");
        }
        if (filter === "SUCCEEDED") return payments.filter((p) => p.refundStatus === "SUCCEEDED");
        return payments;
    }, [payments, filter]);

    const saving = savingId !== null;

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-navy-900">Quản lý Thanh toán & Hoàn tiền</h1>
                    <p className="mt-1 text-sm text-gray-500">
                        {loading ? "Đang tải…" : `${payments.length} giao dịch`}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void load()}
                    disabled={loading || saving}
                    className="btn-secondary"
                >
                    Làm mới
                </button>
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc trạng thái hoàn tiền">
                {(
                    [
                        ["ALL", `Tất cả (${payments.length})`],
                        ["REVIEW", `Cần đối soát (${reviewCount})`],
                        ["IN_PROGRESS", "Đang hoàn tiền"],
                        ["SUCCEEDED", "Đã hoàn tiền"],
                    ] as [RefundFilter, string][]
                ).map(([key, label]) => (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={filter === key}
                        onClick={() => {
                            setFilter(key);
                            setEditingId(null);
                        }}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                            filter === key
                                ? "border-[#315b49] bg-[#315b49] text-white"
                                : "border-gray-200 bg-white text-gray-700 hover:border-[#315b49]"
                        }`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {error && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {error}
                </p>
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
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">ID</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Mã booking</th>
                                <th scope="col" className="px-4 py-3 text-right font-medium text-gray-500">Số tiền</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Phương thức</th>
                                <th scope="col" className="px-4 py-3 text-center font-medium text-gray-500">Trạng thái</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Mã GD</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Hoàn tiền</th>
                                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-500">Thời gian</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {visiblePayments.map((p) => (
                                <tr key={p.id} className="transition-colors hover:bg-slate-50/50">
                                    <td className="px-4 py-3 font-mono text-xs text-gray-400">#{p.id}</td>
                                    <td className="px-4 py-3 font-mono text-xs font-medium text-brand-500">
                                        {p.bookingCode}
                                    </td>
                                    <td className="px-4 py-3 text-right font-medium text-gray-900">
                                        {vndFormatter.format(p.amount)}
                                    </td>
                                    <td className="px-4 py-3 text-center">{METHOD_LABELS[p.method] ?? p.method}</td>
                                    <td className="px-4 py-3 text-center">
                                        <span className={`badge ${STATUS_BADGE[p.status] ?? "badge-neutral"}`}>
                                            {STATUS_LABELS[p.status] ?? p.status}
                                        </span>
                                    </td>
                                    <td
                                        className="px-4 py-3 font-mono text-xs text-gray-500 max-w-[140px] truncate"
                                        title={p.transactionRef || undefined}
                                    >
                                        {p.transactionRef || "—"}
                                    </td>
                                    <td className="px-4 py-3">
                                        <RefundSummary payment={p} />
                                        {p.refundStatus === "REVIEW" &&
                                            (editingId === p.id ? (
                                                <form onSubmit={(e) => void reconcile(e, p)} className="mt-2 space-y-2">
                                                    <label className="label">
                                                        Số tiền VNPay đã hoàn
                                                        <input
                                                            className="input"
                                                            name="amount"
                                                            type="number"
                                                            min="0.01"
                                                            max={p.amount}
                                                            step="0.01"
                                                            defaultValue={p.refundAmount ?? ""}
                                                            required
                                                        />
                                                    </label>
                                                    <label className="label">
                                                        Mã hoàn tiền trên VNPay
                                                        <input
                                                            className="input"
                                                            name="reference"
                                                            inputMode="numeric"
                                                            maxLength={15}
                                                            pattern="[0-9]{1,15}"
                                                            title="Nhập 1 đến 15 chữ số mã hoàn tiền từ VNPay"
                                                            required
                                                        />
                                                    </label>
                                                    <div className="flex flex-wrap gap-1">
                                                        <button type="submit" className="btn-primary btn-sm" disabled={saving}>
                                                            {savingId === p.id ? "Đang lưu…" : "Ghi nhận đối soát"}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="btn-ghost btn-sm"
                                                            disabled={saving}
                                                            onClick={() => setEditingId(null)}
                                                        >
                                                            Đóng
                                                        </button>
                                                    </div>
                                                </form>
                                            ) : (
                                                <div className="mt-1 flex flex-wrap gap-1">
                                                    <button
                                                        type="button"
                                                        className="btn-ghost btn-sm text-brand-700"
                                                        disabled={saving}
                                                        onClick={() => void retry(p.id)}
                                                    >
                                                        {savingId === p.id ? "Đang xử lý…" : "Thử hoàn lại"}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="btn-ghost btn-sm"
                                                        disabled={saving}
                                                        onClick={() => setEditingId(p.id)}
                                                    >
                                                        Đối soát thủ công
                                                    </button>
                                                </div>
                                            ))}
                                    </td>
                                    <td className="px-4 py-3 text-xs text-gray-500">
                                        {p.paidAt ? formatDateTimeVi(p.paidAt) : "—"}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {visiblePayments.length === 0 && (
                        <div className="py-12 text-center text-gray-500">Không có giao dịch phù hợp</div>
                    )}
                </div>
            )}
        </div>
    );
}
