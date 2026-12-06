package com.hotel.booking.auth;

import com.hotel.booking.auth.dto.AuthResponse;
import com.hotel.booking.auth.dto.ChangePasswordRequest;
import com.hotel.booking.auth.dto.ForgotPasswordRequest;
import com.hotel.booking.auth.dto.UpdateProfileRequest;
import com.hotel.booking.auth.dto.LoginRequest;
import com.hotel.booking.auth.dto.ResetPasswordRequest;
import com.hotel.booking.auth.dto.MessageResponse;
import com.hotel.booking.auth.dto.OtpSendRequest;
import com.hotel.booking.auth.dto.OtpVerifyRequest;
import com.hotel.booking.auth.dto.RefreshRequest;
import com.hotel.booking.auth.dto.RegisterRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @org.springframework.web.bind.annotation.GetMapping("/me")
    @org.springframework.security.access.prepost.PreAuthorize("isAuthenticated()")
    public SessionResponse me(@org.springframework.security.core.annotation.AuthenticationPrincipal
                             com.hotel.booking.security.CustomUserPrincipal principal) {
        var user = principal.getUser();
        return toSession(user);
    }

    private static SessionResponse toSession(com.hotel.booking.user.entity.User user) {
        return new SessionResponse(user.getId(), user.getEmail(), user.getRole().getName().name(),
                user.getAssignedHotel() == null ? null : user.getAssignedHotel().getId(),
                user.getFullName(), user.getPhone());
    }

    public record SessionResponse(Long userId, String email, String role, Long assignedHotelId,
                                  String fullName, String phone) {}

    @org.springframework.web.bind.annotation.PutMapping("/profile")
    @org.springframework.security.access.prepost.PreAuthorize("isAuthenticated()")
    public SessionResponse updateProfile(@org.springframework.security.core.annotation.AuthenticationPrincipal
                                         com.hotel.booking.security.CustomUserPrincipal principal,
                                         @Valid @RequestBody UpdateProfileRequest request) {
        return toSession(authService.updateProfile(principal.getUserId(), request.getFullName(), request.getPhone()));
    }

    @PostMapping("/password/change")
    @org.springframework.security.access.prepost.PreAuthorize("isAuthenticated()")
    public ResponseEntity<AuthResponse> changePassword(@org.springframework.security.core.annotation.AuthenticationPrincipal
                                                       com.hotel.booking.security.CustomUserPrincipal principal,
                                                       @Valid @RequestBody ChangePasswordRequest request) {
        return ResponseEntity.ok(authService.changePassword(
                principal.getUserId(), request.getCurrentPassword(), request.getNewPassword()));
    }

    @PostMapping("/register")
    public ResponseEntity<MessageResponse> register(@Valid @RequestBody RegisterRequest request) {
        authService.register(request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(new MessageResponse("Dang ky thanh cong, vui long kiem tra email de lay ma OTP xac thuc"));
    }

    @PostMapping("/otp/send")
    public ResponseEntity<MessageResponse> resendOtp(@Valid @RequestBody OtpSendRequest request) {
        authService.resendOtp(request.getEmail());
        return ResponseEntity.ok(new MessageResponse("Da gui lai ma OTP (neu tai khoan ton tai va chua xac thuc)"));
    }

    @PostMapping("/otp/verify")
    public ResponseEntity<MessageResponse> verifyOtp(@Valid @RequestBody OtpVerifyRequest request) {
        authService.verifyRegistrationOtp(request.getEmail(), request.getOtpCode());
        return ResponseEntity.ok(new MessageResponse("Xac thuc tai khoan thanh cong, ban co the dang nhap"));
    }

    @PostMapping("/password/forgot")
    public ResponseEntity<MessageResponse> forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        authService.forgotPassword(request.getEmail());
        return ResponseEntity.ok(new MessageResponse("Neu email ton tai, ma OTP dat lai mat khau da duoc gui"));
    }

    @PostMapping("/password/reset")
    public ResponseEntity<MessageResponse> resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        authService.resetPassword(request.getEmail(), request.getOtpCode(), request.getNewPassword());
        return ResponseEntity.ok(new MessageResponse("Dat lai mat khau thanh cong, ban co the dang nhap"));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(@Valid @RequestBody RefreshRequest request) {
        return ResponseEntity.ok(authService.refresh(request.getRefreshToken()));
    }
}
