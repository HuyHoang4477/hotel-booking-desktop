package com.hotel.booking.auth;

import com.hotel.booking.auth.dto.AuthResponse;
import com.hotel.booking.auth.dto.LoginRequest;
import com.hotel.booking.auth.dto.RegisterRequest;
import com.hotel.booking.common.exception.AccountLockedException;
import com.hotel.booking.common.exception.AccountNotVerifiedException;
import com.hotel.booking.common.exception.BadRequestException;
import com.hotel.booking.common.exception.EmailAlreadyExistsException;
import com.hotel.booking.common.exception.EmailDeliveryException;
import com.hotel.booking.common.exception.InvalidCredentialsException;
import com.hotel.booking.common.exception.InvalidTokenException;
import com.hotel.booking.notification.EmailService;
import com.hotel.booking.otp.OtpPurpose;
import com.hotel.booking.otp.OtpService;
import com.hotel.booking.security.JwtTokenProvider;
import com.hotel.booking.user.entity.RoleName;
import com.hotel.booking.user.entity.User;
import com.hotel.booking.user.entity.UserStatus;
import com.hotel.booking.user.repository.RoleRepository;
import com.hotel.booking.user.repository.UserRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;
    private final OtpService otpService;
    private final EmailService emailService;
    private final JwtTokenProvider jwtTokenProvider;
    private final LoginAttemptService loginAttemptService;

    public AuthService(UserRepository userRepository, RoleRepository roleRepository,
                       PasswordEncoder passwordEncoder, OtpService otpService,
                       EmailService emailService, JwtTokenProvider jwtTokenProvider,
                       LoginAttemptService loginAttemptService) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.passwordEncoder = passwordEncoder;
        this.otpService = otpService;
        this.emailService = emailService;
        this.jwtTokenProvider = jwtTokenProvider;
        this.loginAttemptService = loginAttemptService;
    }

    @Transactional
    public void register(RegisterRequest request) {
        String email = request.getEmail().trim().toLowerCase();
        User existingUser = userRepository.findByEmail(email).orElse(null);

        if (existingUser != null && existingUser.getStatus() != UserStatus.UNVERIFIED) {
            throw new EmailAlreadyExistsException(email);
        }

        var guestRole = roleRepository.findByName(RoleName.ROLE_GUEST)
                .orElseThrow(() -> new IllegalStateException("Chua seed ROLE_GUEST trong DB"));

        User user = existingUser != null ? existingUser : User.builder()
                .email(email)
                .status(UserStatus.UNVERIFIED)
                .build();

        user.setFullName(request.getFullName().trim());
        user.setPasswordHash(passwordEncoder.encode(request.getPassword()));
        user.setPhone(request.getPhone());
        user.setStatus(UserStatus.UNVERIFIED);
        user.setRole(guestRole);
        userRepository.save(user);

        sendRegistrationOtp(user);
    }

    /** Gui lai OTP dang ky (co rate-limit trong OtpService) */
    public void resendOtp(String rawEmail) {
        String email = rawEmail.trim().toLowerCase();
        User user = userRepository.findByEmail(email)
                .orElseThrow(InvalidCredentialsException::new); // khong lo thong tin email co ton tai hay khong

        if (user.getStatus() != UserStatus.UNVERIFIED) {
            // Tai khoan da active roi thi khong can OTP nua - tra loi trung lap co chu dich
            return;
        }
        sendRegistrationOtp(user);
    }

    private void sendRegistrationOtp(User user) {
        String code = otpService.generate(OtpPurpose.REGISTER, user.getEmail());
        try {
            emailService.sendOtpEmail(user.getEmail(), user.getFullName(), code);
        } catch (EmailDeliveryException e) {
            // Khong giu OTP/cooldown cho email chua he gui duoc, de nguoi dung thu lai ngay
            otpService.invalidate(OtpPurpose.REGISTER, user.getEmail());
            throw e;
        }
    }

    @Transactional
    public void verifyRegistrationOtp(String rawEmail, String otpCode) {
        String email = rawEmail.trim().toLowerCase();
        otpService.verify(OtpPurpose.REGISTER, email, otpCode); // throw neu sai/het han

        User user = userRepository.findByEmail(email)
                .orElseThrow(InvalidCredentialsException::new);
        user.setStatus(UserStatus.ACTIVE);
        userRepository.save(user);
    }

    /**
     * Quen mat khau: chi gui OTP cho tai khoan ACTIVE. Email khong ton tai / chua xac thuc
     * van tra thanh cong (khong lo thong tin tai khoan). Loi gui email van bao that (503).
     */
    public void forgotPassword(String rawEmail) {
        String email = rawEmail.trim().toLowerCase();
        User user = userRepository.findByEmail(email).orElse(null);
        if (user == null || user.getStatus() != UserStatus.ACTIVE) {
            return;
        }
        String code = otpService.generate(OtpPurpose.RESET_PASSWORD, email);
        try {
            emailService.sendPasswordResetEmail(email, user.getFullName(), code);
        } catch (EmailDeliveryException e) {
            otpService.invalidate(OtpPurpose.RESET_PASSWORD, email);
            throw e;
        }
    }

    @Transactional
    public void resetPassword(String rawEmail, String otpCode, String newPassword) {
        String email = rawEmail.trim().toLowerCase();
        otpService.verify(OtpPurpose.RESET_PASSWORD, email, otpCode); // throw neu sai/het han
        User user = userRepository.findByEmail(email)
                .orElseThrow(InvalidCredentialsException::new);
        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new InvalidCredentialsException();
        }
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setPasswordChangedAt(java.time.Instant.now());
        userRepository.save(user);
        loginAttemptService.clear(email);
    }

    public AuthResponse login(LoginRequest request) {
        String email = request.getEmail().trim().toLowerCase();
        loginAttemptService.checkAllowed(email);

        User user = userRepository.findByEmail(email).orElse(null);
        if (user == null || !passwordEncoder.matches(request.getPassword(), user.getPasswordHash())) {
            loginAttemptService.recordFailure(email);
            throw new InvalidCredentialsException();
        }
        if (user.getStatus() == UserStatus.UNVERIFIED) {
            throw new AccountNotVerifiedException();
        }
        if (user.getStatus() == UserStatus.LOCKED) {
            throw new AccountLockedException();
        }

        loginAttemptService.clear(email);
        return buildAuthResponse(user);
    }

    /** Doi mat khau khi da dang nhap: cac token cu bi vo hieu, tra token moi cho phien hien tai. */
    @Transactional
    public AuthResponse changePassword(Long userId, String currentPassword, String newPassword) {
        User user = userRepository.findById(userId).orElseThrow(InvalidCredentialsException::new);
        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new InvalidCredentialsException("Mat khau hien tai khong dung");
        }
        if (passwordEncoder.matches(newPassword, user.getPasswordHash())) {
            throw new BadRequestException("Mat khau moi phai khac mat khau hien tai");
        }
        user.setPasswordHash(passwordEncoder.encode(newPassword));
        user.setPasswordChangedAt(java.time.Instant.now());
        userRepository.save(user);
        return buildAuthResponse(user);
    }

    @Transactional
    public User updateProfile(Long userId, String fullName, String phone) {
        User user = userRepository.findById(userId).orElseThrow(InvalidCredentialsException::new);
        user.setFullName(fullName.trim());
        user.setPhone(phone == null || phone.isBlank() ? null : phone.trim());
        return userRepository.save(user);
    }

    public AuthResponse refresh(String refreshToken) {
        var principal = jwtTokenProvider.parseAndValidate(refreshToken, "REFRESH");
        User user = userRepository.findById(principal.userId())
                .orElseThrow(() -> new InvalidTokenException("Tai khoan khong ton tai"));

        if (user.getStatus() != UserStatus.ACTIVE) {
            throw new InvalidTokenException("Tai khoan khong o trang thai hoat dong");
        }
        if (user.isTokenRevoked(principal.issuedAt())) {
            throw new InvalidTokenException("Phien dang nhap da het hieu luc, vui long dang nhap lai");
        }

        return buildAuthResponse(user);
    }

    private AuthResponse buildAuthResponse(User user) {
        String roleName = user.getRole().getName().name();
        String accessToken = jwtTokenProvider.generateAccessToken(user.getId(), user.getEmail(), roleName);
        String refreshToken = jwtTokenProvider.generateRefreshToken(user.getId(), user.getEmail(), roleName);

        return AuthResponse.builder()
                .accessToken(accessToken)
                .refreshToken(refreshToken)
                .tokenType("Bearer")
                .userId(user.getId())
                .fullName(user.getFullName())
                .email(user.getEmail())
                .role(roleName)
                .build();
    }
}