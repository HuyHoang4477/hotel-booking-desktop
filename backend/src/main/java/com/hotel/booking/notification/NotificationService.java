package com.hotel.booking.notification;

import com.hotel.booking.booking.entity.Booking;
import com.hotel.booking.booking.entity.BookingStatus;
import com.hotel.booking.booking.repository.BookingRepository;
import com.hotel.booking.notification.entity.NotificationChannel;
import com.hotel.booking.notification.entity.NotificationLog;
import com.hotel.booking.notification.entity.NotificationStatus;
import com.hotel.booking.notification.entity.NotificationType;
import com.hotel.booking.notification.repository.NotificationLogRepository;
import com.hotel.booking.payment.repository.PaymentRepository;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Slf4j
@Service
public class NotificationService {
    private static final int MAX_ATTEMPTS = 3;
    private static final int BATCH_SIZE = 5;

    private final BookingRepository bookings;
    private final PaymentRepository payments;
    private final NotificationLogRepository deliveries;
    private final EmailService email;
    private final ZaloNotificationService zalo;
    private final TransactionTemplate transactions;

    public NotificationService(BookingRepository bookings, PaymentRepository payments,
                               NotificationLogRepository deliveries, EmailService email,
                               ZaloNotificationService zalo, PlatformTransactionManager transactionManager) {
        this.bookings = bookings;
        this.payments = payments;
        this.deliveries = deliveries;
        this.email = email;
        this.zalo = zalo;
        this.transactions = new TransactionTemplate(transactionManager);
    }

    public void queueBookingConfirmed(Long bookingId) {
        enqueue(bookings.findById(bookingId).orElseThrow(),
                null, NotificationChannel.EMAIL, NotificationType.BOOKING_CONFIRM);
    }

    public void queuePaymentSuccess(Long paymentId) {
        var payment = payments.findById(paymentId).orElseThrow();
        enqueue(payment.getBooking(), paymentId, NotificationChannel.EMAIL, NotificationType.PAYMENT_SUCCESS);
    }

    private void enqueue(Booking booking, Long paymentId, NotificationChannel channel, NotificationType type) {
        deliveries.save(NotificationLog.builder()
                .bookingId(booking.getId()).userId(booking.getUser().getId()).paymentId(paymentId)
                .type(type).channel(channel).content(booking.getCode())
                .status(NotificationStatus.PENDING).nextAttemptAt(Instant.now()).build());
    }

    @Scheduled(fixedDelayString = "${app.notification.scan-ms:10000}",
               initialDelayString = "${app.notification.scan-ms:10000}")
    public void processDue() {
        for (int i = 0; i < BATCH_SIZE; i++) {
            if (!Boolean.TRUE.equals(transactions.execute(tx -> processOne()))) return;
        }
    }

    private boolean processOne() {
        var next = deliveries.lockNextDue(Instant.now());
        if (next.isEmpty()) return false;

        NotificationLog delivery = next.orElseThrow();
        Booking booking = bookings.findById(delivery.getBookingId()).orElseThrow();
        if (delivery.getType() == NotificationType.BOOKING_CONFIRM && booking.getStatus() == BookingStatus.CANCELLED) {
            delivery.setStatus(NotificationStatus.SKIPPED);
            return true;
        }
        delivery.setAttempts(delivery.getAttempts() + 1);
        try {
            delivery.setStatus(send(delivery, booking));
        } catch (Exception ex) {
            log.warn("Notification {} on {} failed on attempt {} ({})", delivery.getId(),
                    delivery.getChannel(), delivery.getAttempts(), ex.getClass().getSimpleName());
            if (delivery.getAttempts() < MAX_ATTEMPTS) {
                delivery.setNextAttemptAt(Instant.now().plus(delivery.getAttempts() == 1 ? 1 : 5, ChronoUnit.MINUTES));
            } else {
                delivery.setStatus(NotificationStatus.FAILED);
                if (delivery.getChannel() == NotificationChannel.EMAIL) {
                    enqueue(booking, delivery.getPaymentId(), NotificationChannel.ZALO, delivery.getType());
                }
            }
        }
        return true;
    }

    private NotificationStatus send(NotificationLog delivery, Booking booking) throws jakarta.mail.MessagingException {
        var user = booking.getUser();
        boolean confirmation = delivery.getType() == NotificationType.BOOKING_CONFIRM;
        if (delivery.getChannel() == NotificationChannel.ZALO) {
            Map<String, String> data = confirmation
                    ? Map.of("booking_code", booking.getCode(), "hotel_name", booking.getRoomType().getHotel().getName(),
                            "check_in", booking.getCheckIn().toString(), "check_out", booking.getCheckOut().toString())
                    : Map.of("booking_code", booking.getCode(), "amount", payments.findById(delivery.getPaymentId())
                            .orElseThrow().getAmount().stripTrailingZeros().toPlainString());
            return zalo.send(user.getPhone(), delivery.getType(), "LuxStay" + delivery.getId(), data);
        }
        if (confirmation) {
            email.sendBookingConfirmationEmail(user.getEmail(), user.getFullName(), booking.getCode(),
                    booking.getRoomType().getHotel().getName(), booking.getRoomType().getName(),
                    booking.getCheckIn(), booking.getCheckOut());
        } else {
            var payment = payments.findById(delivery.getPaymentId()).orElseThrow();
            email.sendPaymentSuccessEmail(user.getEmail(), user.getFullName(), booking.getCode(), payment.getAmount());
        }
        return NotificationStatus.SENT;
    }
}
