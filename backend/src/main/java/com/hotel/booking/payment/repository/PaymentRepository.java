package com.hotel.booking.payment.repository;

import com.hotel.booking.payment.entity.Payment;
import com.hotel.booking.payment.entity.PaymentStatus;
import com.hotel.booking.payment.entity.RefundStatus;
import java.math.BigDecimal;
import java.time.Instant;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    record MoneyMovement(Instant occurredAt, BigDecimal amount) {}

    @Query("""
            select new com.hotel.booking.payment.repository.PaymentRepository$MoneyMovement(p.paidAt, p.amount)
            from Payment p
            where p.booking.roomType.hotel.id = :hotelId and p.status in :statuses
                and p.paidAt >= :start and p.paidAt < :end
            """)
    List<MoneyMovement> findCollections(Long hotelId, List<PaymentStatus> statuses, Instant start, Instant end);

    @Query("""
            select new com.hotel.booking.payment.repository.PaymentRepository$MoneyMovement(p.refundedAt, p.refundAmount)
            from Payment p
            where p.booking.roomType.hotel.id = :hotelId and p.refundStatus = :status
                and p.refundedAt >= :start and p.refundedAt < :end and p.refundAmount is not null
            """)
    List<MoneyMovement> findRefunds(Long hotelId, RefundStatus status, Instant start, Instant end);

    Optional<Payment> findByTransactionRef(String transactionRef);

    boolean existsByBookingIdAndStatusIn(Long bookingId, List<PaymentStatus> statuses);

    @Query("select p.booking.id from Payment p where p.transactionRef = :reference")
    Optional<Long> findBookingIdByReference(String reference);

    Optional<Payment> findFirstByBookingIdAndStatusAndVnpCreateDateIsNotNullOrderByIdDesc(
            Long bookingId, PaymentStatus status);

    List<Payment> findByBookingIdAndStatusAndRefundStatusIsNullOrderById(Long bookingId, PaymentStatus status);

    List<Payment> findTop10ByRefundStatusOrderById(RefundStatus status);

    @Modifying
    @Query("update Payment p set p.refundStatus = :target, p.updatedAt = :now where p.id = :id and p.refundStatus = :source")
    int transitionRefund(Long id, RefundStatus source, RefundStatus target, Instant now);

    @Modifying
    @Query("""
            update Payment p set p.refundStatus = :target, p.updatedAt = :now
            where p.refundStatus = :source and p.updatedAt < :threshold
            """)
    int reviewStaleRefunds(RefundStatus source, RefundStatus target, Instant threshold, Instant now);

    List<Payment> findByBookingIdOrderByIdDesc(Long bookingId);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Payment p where p.id = :id")
    Optional<Payment> lockById(Long id);
}
