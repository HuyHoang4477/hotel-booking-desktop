import type { PaymentResponse, RefundStatus } from "@/lib/api/types";

const labels: Record<RefundStatus, string> = {
    PENDING: "Chờ hoàn tiền",
    PROCESSING: "Đang hoàn tiền",
    SUCCEEDED: "Đã hoàn tiền",
    REVIEW: "Chờ đối soát",
};
const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

export function RefundSummary({ payment }: { payment: PaymentResponse }) {
    if (payment.refundStatus == null || payment.refundAmount == null) return null;
    const statusLabel = labels[payment.refundStatus] ?? payment.refundStatus;
    return (
        <div className="text-sm">
            <p>
                {statusLabel} · {currency.format(payment.refundAmount)}
            </p>
            {payment.refundReference && (
                <p className="text-xs text-gray-500">Mã hoàn tiền {payment.refundReference}</p>
            )}
        </div>
    );
}
