package com.hotel.booking.payment.service;

import com.hotel.booking.common.exception.ConflictException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.payment.entity.Payment;
import com.hotel.booking.payment.entity.PaymentTransactionLog;
import com.hotel.booking.payment.repository.PaymentTransactionLogRepository;
import org.springframework.transaction.annotation.Transactional;
import com.hotel.booking.payment.entity.PaymentMethod;
import com.hotel.booking.payment.entity.PaymentStatus;
import com.hotel.booking.payment.entity.RefundStatus;
import com.hotel.booking.payment.event.BookingCancelledEvent;
import com.hotel.booking.payment.repository.PaymentRepository;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

@Slf4j
@Service
public class RefundService {
    private final PaymentRepository payments;
    private final VNPayGatewayService signing;
    private final PaymentTransactionLogRepository audit;
    private final VNPayRefundGateway gateway;
    private final TransactionTemplate transactions;

    public RefundService(PaymentRepository payments, VNPayGatewayService signing, VNPayRefundGateway gateway,
                         PlatformTransactionManager transactionManager, PaymentTransactionLogRepository audit) {
        this.audit = audit;
        this.payments = payments;
        this.signing = signing;
        this.gateway = gateway;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void queueCancellation(BookingCancelledEvent event) {
        BigDecimal remainingFee = event.fee();
        for (Payment payment : payments.findByBookingIdAndStatusAndRefundStatusIsNullOrderById(
                event.bookingId(), PaymentStatus.SUCCESS)) {
            if (payment.getMethod() != PaymentMethod.VNPAY) continue;
            BigDecimal retained = remainingFee.min(payment.getAmount());
            queue(payment, payment.getAmount().subtract(retained));
            remainingFee = remainingFee.subtract(retained);
        }
    }

    // Called inside the booking or IPN transaction.
    void queue(Payment payment, BigDecimal amount) {
        if (amount.signum() <= 0 || payment.getRefundStatus() != null) return;
        payment.setRefundAmount(amount);
        payment.setRefundRequestId(UUID.randomUUID().toString().replace("-", ""));
        payment.setRefundStatus(payment.getVnpCreateDate() == null || payment.getVnpTransactionNo() == null
                ? RefundStatus.REVIEW : RefundStatus.PENDING);
    }

    @Scheduled(fixedDelayString = "${app.vnpay.refund-scan-ms:15000}",
               initialDelayString = "${app.vnpay.refund-scan-ms:15000}")
    public void processPending() {
        Instant now = Instant.now();
        transactions.executeWithoutResult(tx -> payments.reviewStaleRefunds(
                RefundStatus.PROCESSING, RefundStatus.REVIEW, now.minus(5, ChronoUnit.MINUTES), now));
        if (!signing.isConfigured()) return;

        for (Payment payment : payments.findTop10ByRefundStatusOrderById(RefundStatus.PENDING)) {
            var claimed = transactions.execute(tx -> payments.transitionRefund(payment.getId(), RefundStatus.PENDING,
                    RefundStatus.PROCESSING, Instant.now()));
            if (claimed == null || claimed != 1) continue;

            String reference;
            try {
                reference = gateway.refund(payment);
            } catch (RuntimeException ex) {
                // Timeout, missing signature or rejection can all require provider-side reconciliation.
                String reason = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
                if (reason.length() > 240) reason = reason.substring(0, 240);
                final String auditReason = reason;
                log.warn("VNPay refund requires reconciliation for payment {} ({}): {}",
                        payment.getId(), ex.getClass().getSimpleName(), auditReason);
                transactions.executeWithoutResult(tx -> {
                    payments.transitionRefund(payment.getId(), RefundStatus.PROCESSING, RefundStatus.REVIEW, Instant.now());
                    audit.save(PaymentTransactionLog.builder().payment(payment)
                            .responsePayload("Refund moved to REVIEW: " + auditReason).build());
                });
                continue;
            }
            transactions.executeWithoutResult(tx -> {
                Payment current = payments.lockById(payment.getId()).orElseThrow();
                if (current.getRefundStatus() == RefundStatus.PROCESSING) {
                    recordCompletion(current, reference, "Matches verified VNPay response");
                }
            });
        }
    }

    @Transactional
    public Payment reconcile(Long id, BigDecimal amount, String reference, Long adminId) {
        Payment payment = payments.lockById(id).orElseThrow(() -> new ResourceNotFoundException("Payment", id));
        if (payment.getRefundStatus() != RefundStatus.REVIEW || payment.getRefundAmount().compareTo(amount) != 0) {
            throw new ConflictException("Yêu cầu hoàn tiền hoặc số tiền không khớp với giao dịch cần đối soát.");
        }
        recordCompletion(payment, reference, "Confirmed by admin " + adminId);
        return payment;
    }

    @Transactional
    public Payment retryRefund(Long id, Long adminId) {
        Payment payment = payments.lockById(id).orElseThrow(() -> new ResourceNotFoundException("Payment", id));
        if (payment.getRefundStatus() != RefundStatus.REVIEW) {
            throw new ConflictException("Chỉ có thể thử hoàn tiền lại cho giao dịch đang ở trạng thái chờ đối soát.");
        }
        if (payment.getVnpCreateDate() == null || payment.getVnpTransactionNo() == null) {
            throw new ConflictException("Giao dịch thiếu thông tin VNPay gốc nên không thể tự động hoàn lại; vui lòng đối soát thủ công.");
        }
        payment.setRefundRequestId(UUID.randomUUID().toString().replace("-", ""));
        payment.setRefundStatus(RefundStatus.PENDING);
        audit.save(PaymentTransactionLog.builder().payment(payment)
                .requestPayload("Refund retry queued by admin " + adminId + " (" + payment.getRefundRequestId() + ")").build());
        return payment;
    }

    private void recordCompletion(Payment payment, String reference, String note) {
        payment.setRefundStatus(RefundStatus.SUCCEEDED);
        payment.setRefundReference(reference);
        payment.setRefundedAt(Instant.now());
        if (payment.getRefundAmount().compareTo(payment.getAmount()) == 0) {
            payment.setStatus(PaymentStatus.REFUNDED);
        }
        audit.save(PaymentTransactionLog.builder().payment(payment)
                .responsePayload("Refund " + reference + ". " + note).build());
    }
}
