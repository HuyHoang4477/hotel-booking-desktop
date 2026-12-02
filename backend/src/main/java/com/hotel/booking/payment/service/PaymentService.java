package com.hotel.booking.payment.service;

import com.hotel.booking.booking.entity.Booking;
import com.hotel.booking.booking.entity.BookingStatus;
import com.hotel.booking.booking.service.BookingService;
import com.hotel.booking.booking.repository.BookingRepository;
import com.hotel.booking.common.exception.BadRequestException;
import com.hotel.booking.config.VNPayProperties;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import com.hotel.booking.common.exception.ForbiddenBookingAccessException;
import com.hotel.booking.common.exception.InvalidBookingStateException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.notification.event.PaymentSuccessEvent;
import com.hotel.booking.payment.dto.CreatePaymentResponse;
import com.hotel.booking.payment.dto.VnpayIpnResponse;
import com.hotel.booking.payment.entity.Payment;
import com.hotel.booking.payment.entity.PaymentMethod;
import com.hotel.booking.payment.entity.PaymentStatus;
import com.hotel.booking.payment.entity.PaymentTransactionLog;
import com.hotel.booking.payment.repository.PaymentRepository;
import com.hotel.booking.payment.repository.PaymentTransactionLogRepository;
import com.hotel.booking.security.CustomUserPrincipal;
import com.hotel.booking.security.HotelAccess;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Dieu phoi luong thanh toan VNPay - muc 12.2 tai lieu thiet ke.
 *
 * QUAN TRONG: IPN (Server-to-Server) la nguon xac nhan DUY NHAT dang tin cay
 * de chot giao dich, KHONG PHAI Return URL (nguoi dung co the dong trinh
 * duyet, mat mang truoc khi trinh duyet kip redirect ve Return URL).
 */
@Service
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);

    private final PaymentRepository paymentRepository;
    private final BookingRepository bookingRepository;
    private final RefundService refundService;
    private final VNPayProperties properties;
    private final PaymentTransactionLogRepository transactionLogRepository;
    private final BookingService bookingService;
    private final HotelAccess hotelAccess;
    private final VNPayGatewayService vnPayGatewayService;
    private final ApplicationEventPublisher eventPublisher;
    private final org.springframework.transaction.support.TransactionTemplate transactions;

    public PaymentService(PaymentRepository paymentRepository,
                          PaymentTransactionLogRepository transactionLogRepository,
                          BookingService bookingService,
                          HotelAccess hotelAccess,
                          VNPayGatewayService vnPayGatewayService,
                          ApplicationEventPublisher eventPublisher,
                          org.springframework.transaction.PlatformTransactionManager transactionManager,
                          BookingRepository bookingRepository, RefundService refundService, VNPayProperties properties) {
        this.bookingRepository = bookingRepository;
        this.refundService = refundService;
        this.properties = properties;
        this.paymentRepository = paymentRepository;
        this.transactionLogRepository = transactionLogRepository;
        this.bookingService = bookingService;
        this.hotelAccess = hotelAccess;
        this.vnPayGatewayService = vnPayGatewayService;
        this.eventPublisher = eventPublisher;
        this.transactions = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
    }

    @Transactional
    public CreatePaymentResponse createForBooking(Long bookingId, Long userId, String clientIp) {
        Booking booking = bookingService.lockOwnedBooking(bookingId, userId);
        Instant now = Instant.now().truncatedTo(ChronoUnit.SECONDS);
        var holdEnds = booking.getHoldExpiresAt();
        if (booking.getStatus() != BookingStatus.PENDING_PAYMENT || holdEnds == null || !holdEnds.isAfter(now)) {
            throw new InvalidBookingStateException("Đơn không còn trong thời gian chờ thanh toán.");
        }
        if (booking.getTotalPrice().signum() <= 0 || booking.getTotalPrice().movePointRight(2).precision() > 12) {
            throw new BadRequestException("Số tiền không hợp lệ để thanh toán qua VNPay.");
        }

        Payment payment = paymentRepository.findFirstByBookingIdAndStatusAndVnpCreateDateIsNotNullOrderByIdDesc(
                        bookingId, PaymentStatus.PENDING)
                .filter(attempt -> expiry(attempt, holdEnds).isAfter(now))
                .orElseGet(() -> {
                    var saved = paymentRepository.save(Payment.builder()
                            .booking(booking)
                            .amount(booking.getTotalPrice())
                            .method(PaymentMethod.VNPAY)
                            .status(PaymentStatus.PENDING)
                            .transactionRef(booking.getCode() + UUID.randomUUID().toString().replace("-", ""))
                            .vnpCreateDate(vnPayGatewayService.formatDate(now))
                            .build());
                    transactionLogRepository.save(PaymentTransactionLog.builder()
                            .payment(saved).requestPayload("Created VNPay checkout " + saved.getTransactionRef()).build());
                    return saved;
                });

        String paymentUrl = vnPayGatewayService.buildPaymentUrl(payment.getAmount(), payment.getTransactionRef(),
                "Thanh toan booking " + booking.getCode(), clientIp, payment.getVnpCreateDate(), expiry(payment, holdEnds));
        return new CreatePaymentResponse(payment.getId(), payment.getTransactionRef(), paymentUrl);
    }

    private Instant expiry(Payment payment, Instant holdEnds) {
        Instant checkoutEnds = vnPayGatewayService.parseDate(payment.getVnpCreateDate())
                .plus(properties.getExpireMinutes(), ChronoUnit.MINUTES);
        return checkoutEnds.isBefore(holdEnds) ? checkoutEnds : holdEnds;
    }

    /**
     * Xu ly IPN tu VNPay. LUON tra ve VnpayIpnResponse (khong bao gio de
     * exception thoat ra ngoai) vi VNPay chi hieu dung dinh dang RspCode -
     * neu server tra ve HTTP 500/loi khac dinh dang, VNPay se coi la that
     * bai va tiep tuc goi lai IPN nhieu lan.
     */
    public VnpayIpnResponse handleIpn(Map<String, String> params) {
        try {
            return transactions.execute(tx -> processIpn(params));
        } catch (RuntimeException ex) {
            log.error("VNPay IPN transaction failed", ex);
            return VnpayIpnResponse.of("99", "Unknown error");
        }
    }

    private VnpayIpnResponse processIpn(Map<String, String> params) {
        if (!vnPayGatewayService.verifySignature(params)) {
            return VnpayIpnResponse.of("97", "Invalid signature");
        }
        String reference = params.get("vnp_TxnRef");
        Long bookingId = paymentRepository.findBookingIdByReference(reference).orElse(null);
        if (bookingId == null) {
            return VnpayIpnResponse.of("01", "Order not found");
        }

        // Checkout, cancellation, expiry and all attempts for a booking serialize on this row.
        Booking booking = bookingRepository.findLockedById(bookingId).orElseThrow();
        Payment payment = paymentRepository.findByTransactionRef(reference).orElseThrow();
        if (!amountMatches(payment, params.get("vnp_Amount"))) {
            return VnpayIpnResponse.of("04", "Invalid amount");
        }
        if (payment.getStatus() != PaymentStatus.PENDING) {
            return VnpayIpnResponse.of("02", "Order already confirmed");
        }

        String responseCode = params.get("vnp_ResponseCode");
        String transactionStatus = params.get("vnp_TransactionStatus");
        if (responseCode == null || transactionStatus == null) {
            return VnpayIpnResponse.of("99", "Missing transaction status");
        }
        boolean success = "00".equals(responseCode) && "00".equals(transactionStatus);
        Instant now = Instant.now();
        if (success) {
            String transactionNo = params.get("vnp_TransactionNo");
            if (transactionNo == null || !transactionNo.matches("[0-9]{1,15}")) {
                return VnpayIpnResponse.of("99", "Missing transaction number");
            }
            payment.setStatus(PaymentStatus.SUCCESS);
            payment.setPaidAt(now);
            payment.setVnpTransactionNo(transactionNo);
            if (booking.getStatus() == BookingStatus.PENDING_PAYMENT && booking.getHoldExpiresAt() != null
                    && booking.getHoldExpiresAt().isAfter(now)) {
                bookingService.confirm(bookingId, booking.getUser().getId());
                eventPublisher.publishEvent(new PaymentSuccessEvent(payment.getId()));
            } else {
                refundService.queue(payment, payment.getAmount());
            }
        } else if (!"07".equals(responseCode) && !"01".equals(transactionStatus)
                && !"04".equals(transactionStatus) && !"07".equals(transactionStatus)) {
            payment.setStatus(PaymentStatus.FAILED);
        }

        transactionLogRepository.save(PaymentTransactionLog.builder().payment(payment)
                .ipnPayload("Verified IPN. Response " + responseCode + ", transaction status " + transactionStatus)
                .build());
        return VnpayIpnResponse.of("00", "Confirm Success");
    }

    private boolean amountMatches(Payment payment, String amount) {
        return amount != null && amount.matches("[0-9]{1,12}")
                && payment.getAmount().movePointRight(2).compareTo(new BigDecimal(amount)) == 0;
    }

    @Transactional(readOnly = true)
    public java.util.Optional<PaymentReturn> getReturn(Map<String, String> params) {
        if (!vnPayGatewayService.verifySignature(params)) {
            return java.util.Optional.empty();
        }
        return paymentRepository.findByTransactionRef(params.get("vnp_TxnRef"))
                .filter(payment -> amountMatches(payment, params.get("vnp_Amount")))
                .map(payment -> new PaymentReturn(payment.getBooking().getId(),
                        payment.getStatus(), payment.getRefundStatus()));
    }

    public record PaymentReturn(Long bookingId, PaymentStatus status,
                                com.hotel.booking.payment.entity.RefundStatus refundStatus) {}

    @Transactional(readOnly = true)
    public java.util.List<com.hotel.booking.payment.dto.PaymentResponse> listForBooking(Long bookingId) {
        return paymentRepository.findByBookingIdOrderByIdDesc(bookingId).stream()
                .map(com.hotel.booking.payment.dto.PaymentResponse::new).toList();
    }

    @Transactional(readOnly = true)
    public Payment getById(Long paymentId, CustomUserPrincipal principal) {
        Payment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new ResourceNotFoundException("Payment", paymentId));
        if (!hotelAccess.canAccessBooking(principal, payment.getBooking())) {
            throw new ForbiddenBookingAccessException();
        }
        return payment;
    }
}
