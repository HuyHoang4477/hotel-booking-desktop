package com.hotel.booking.admin.controller;

import com.hotel.booking.payment.dto.PaymentResponse;
import com.hotel.booking.payment.repository.PaymentRepository;
import com.hotel.booking.payment.service.RefundService;
import com.hotel.booking.security.CustomUserPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.math.BigDecimal;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Danh sach thanh toan cho Admin doi soat. Chi ADMIN duoc xem (muc 6.1).
 */
@RestController
@RequestMapping("/api/admin/payments")
@PreAuthorize("hasRole('ADMIN')")
public class AdminPaymentController {

    private final PaymentRepository paymentRepository;

    private final RefundService refunds;

    public AdminPaymentController(PaymentRepository paymentRepository, RefundService refunds) {
        this.refunds = refunds;
        this.paymentRepository = paymentRepository;
    }

    @PutMapping("/{id}/refund-reconciliation")
    public PaymentResponse reconcileRefund(@PathVariable Long id, @Valid @RequestBody ReconciledRefund request,
                                           @AuthenticationPrincipal CustomUserPrincipal principal) {
        return new PaymentResponse(refunds.reconcile(id, request.amount(), request.reference(), principal.getUserId()));
    }

    @PostMapping("/{id}/refund-retry")
    public PaymentResponse retryRefund(@PathVariable Long id,
                                       @AuthenticationPrincipal CustomUserPrincipal principal) {
        return new PaymentResponse(refunds.retryRefund(id, principal.getUserId()));
    }

    public record ReconciledRefund(@NotNull @DecimalMin(value = "0", inclusive = false) BigDecimal amount,
                                   @NotNull @Pattern(regexp = "[0-9]{1,15}") String reference) {}

    @GetMapping
    public List<PaymentResponse> list() {
        return paymentRepository.findAll().stream().map(PaymentResponse::new).toList();
    }
}
