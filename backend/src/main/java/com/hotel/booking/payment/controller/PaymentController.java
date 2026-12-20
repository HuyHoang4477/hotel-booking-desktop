package com.hotel.booking.payment.controller;

import com.hotel.booking.payment.dto.CreatePaymentResponse;
import com.hotel.booking.payment.dto.PaymentResponse;
import com.hotel.booking.payment.dto.VnpayIpnResponse;
import com.hotel.booking.payment.service.PaymentService;
import com.hotel.booking.config.VNPayProperties;
import java.net.URI;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import com.hotel.booking.security.CustomUserPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    private final PaymentService paymentService;

    private final VNPayProperties properties;

    public PaymentController(PaymentService paymentService, VNPayProperties properties) {
        this.paymentService = paymentService;
        this.properties = properties;
    }

    @PreAuthorize("hasRole('GUEST')")
    @PostMapping("/bookings/{bookingId}/create")
    public ResponseEntity<CreatePaymentResponse> create(
            @AuthenticationPrincipal CustomUserPrincipal principal,
            @PathVariable Long bookingId,
            HttpServletRequest httpRequest) {
        String clientIp = extractClientIp(httpRequest);
        var response = paymentService.createForBooking(bookingId, principal.getUserId(), clientIp);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    /**
     * VNPay redirect TRINH DUYET nguoi dung ve day (GET) sau khi thanh toan.
     * CHI dung de HIEN THI ket qua cho nguoi dung - KHONG dung de chot don
     * hang (xem ghi chu trong PaymentService.handleIpn). Endpoint nay la
     * PUBLIC (SecurityConfig) vi trinh duyet cua khach goi, khong kem JWT.
     */
    @GetMapping(value = "/vnpay/return", produces = MediaType.TEXT_HTML_VALUE)
    public ResponseEntity<String> handleReturn(@RequestParam Map<String, String> allParams) {
        if (properties.isConfirmOnReturn()) {
            paymentService.handleIpn(allParams);
        }
        var result = paymentService.getReturn(allParams);
        if (result.isEmpty()) {
            return returnPage(HttpStatus.BAD_REQUEST, "Không xác thực được kết quả thanh toán.");
        }
        var payment = result.orElseThrow();
        URI app = appDestination(payment.bookingId());
        if (app != null) {
            return ResponseEntity.status(HttpStatus.SEE_OTHER).cacheControl(CacheControl.noStore()).location(app).build();
        }
        String message = payment.refundStatus() != null ? "Giao dịch đang hoặc đã được xử lý hoàn tiền." : switch (payment.status()) {
            case SUCCESS -> "Thanh toán đã được xác nhận.";
            case FAILED -> "Thanh toán không thành công.";
            case REFUNDED -> "Giao dịch đã được hoàn tiền.";
            case PENDING -> "Đang chờ VNPay xác nhận thanh toán.";
        };
        return returnPage(HttpStatus.OK, message);
    }

    private URI appDestination(Long bookingId) {
        if (properties.getAppUrl() == null || properties.getAppUrl().isBlank()) return null;
        try {
            URI base = URI.create(properties.getAppUrl());
            boolean loopback = "localhost".equalsIgnoreCase(base.getHost()) || "127.0.0.1".equals(base.getHost());
            if (base.getHost() != null && base.getUserInfo() == null
                    && ("https".equalsIgnoreCase(base.getScheme()) || (loopback && "http".equalsIgnoreCase(base.getScheme())))) {
                return base.resolve("/book/" + bookingId + "/payment");
            }
        } catch (IllegalArgumentException ignored) {
            // Use the local result page if the configured frontend origin is invalid.
        }
        return null;
    }

    private ResponseEntity<String> returnPage(HttpStatus status, String message) {
        return ResponseEntity.status(status).contentType(MediaType.parseMediaType("text/html;charset=UTF-8"))
                .cacheControl(CacheControl.noStore()).body("""
                        <!doctype html>
                        <html lang="vi"><meta charset="utf-8"><title>Thanh toán LuxStay</title>
                        <main><h1>%s</h1><p>Quay lại ứng dụng LuxStay để xem trạng thái đặt phòng.</p></main>
                        </html>
                        """.formatted(message));
    }

    /**
     * VNPay SERVER goi truc tiep den day (GET, Server-to-Server) - day la
     * nguon xac nhan giao dich DUY NHAT duoc tin tuong. PUBLIC vi VNPay
     * khong gui JWT; bao mat bang xac thuc chu ky HMAC ben trong PaymentService.
     */
    @GetMapping("/vnpay/ipn")
    public VnpayIpnResponse handleIpn(@RequestParam Map<String, String> allParams) {
        return paymentService.handleIpn(allParams);
    }

    @PreAuthorize("hasAnyRole('GUEST', 'STAFF', 'ADMIN') and @hotelAccess.booking(principal, #bookingId)")
    @GetMapping("/bookings/{bookingId}")
    public java.util.List<PaymentResponse> listForBooking(@PathVariable Long bookingId) {
        return paymentService.listForBooking(bookingId);
    }

    @PreAuthorize("hasAnyRole('GUEST', 'STAFF', 'ADMIN')")
    @GetMapping("/{id}")
    public PaymentResponse getById(@AuthenticationPrincipal CustomUserPrincipal principal, @PathVariable Long id) {
        return new PaymentResponse(paymentService.getById(id, principal));
    }

    private String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }
}
