package com.hotel.booking.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.hotel.booking.auth.dto.AuthResponse;
import com.hotel.booking.auth.dto.LoginRequest;
import com.hotel.booking.auth.dto.RegisterRequest;
import com.hotel.booking.common.exception.AccountLockedException;
import com.hotel.booking.common.exception.AccountNotVerifiedException;
import com.hotel.booking.common.exception.EmailAlreadyExistsException;
import com.hotel.booking.common.exception.EmailDeliveryException;
import com.hotel.booking.common.exception.InvalidCredentialsException;
import com.hotel.booking.notification.EmailService;
import com.hotel.booking.otp.OtpPurpose;
import com.hotel.booking.otp.OtpService;
import com.hotel.booking.security.JwtTokenProvider;
import com.hotel.booking.user.entity.Role;
import com.hotel.booking.user.entity.RoleName;
import com.hotel.booking.user.entity.User;
import com.hotel.booking.user.entity.UserStatus;
import com.hotel.booking.user.repository.RoleRepository;
import com.hotel.booking.user.repository.UserRepository;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

/**
 * ===================================================================
 *   UNIT TEST cho AuthService
 * ===================================================================
 *
 *  UNIT TEST la gi?
 *  ─────────────────
 *  - Test DUY NHAT logic cua 1 class (o day la AuthService).
 *  - Tat ca cac dependency (UserRepository, OtpService, EmailService...)
 *    deu bi "gia mao" (mock) boi Mockito -> khong can database, khong can
 *    Redis, khong can SMTP server that.
 *  - Chay CUC NHANH (< 1 giay) vi khong khoi dong Spring Boot.
 *
 *  Cach doc file nay:
 *  ──────────────────
 *  1. @Mock   = tao 1 doi tuong gia, chua lam gi ca (tra ve null/false).
 *  2. @InjectMocks = Mockito tu dong truyen tat ca @Mock vao constructor
 *                    cua AuthService.
 *  3. when(...).thenReturn(...) = "khi ai goi ham X, thi tra ve Y".
 *  4. verify(mock).method(...)  = "kiem tra rang ham nay DA DUOC GOI".
 *  5. assertThat(X).isEqualTo(Y)= "X phai bang Y, neu khong thi test FAIL".
 *
 *  Tai sao dung @Nested?
 *  ─────────────────────
 *  Nhom cac test case CUNG CHUC NANG lai voi nhau de de doc. Vi du:
 *  - Nhom "Dang ky" gom: dang ky thanh cong, email da ton tai...
 *  - Nhom "Dang nhap" gom: dang nhap thanh cong, sai mat khau...
 * ===================================================================
 */
@ExtendWith(MockitoExtension.class)  // Bat Mockito ho tro cho JUnit 5
class AuthServiceTest {

    // ─── Khai bao cac Mock (doi tuong gia) ──────────────────────
    @Mock private UserRepository userRepository;
    @Mock private RoleRepository roleRepository;
    @Mock private PasswordEncoder passwordEncoder;
    @Mock private OtpService otpService;
    @Mock private EmailService emailService;
    @Mock private LoginAttemptService loginAttemptService;
    @Mock private JwtTokenProvider jwtTokenProvider;

    // ─── Doi tuong chinh can test (Mockito tu inject cac Mock vao) ───
    @InjectMocks private AuthService authService;

    // ─── Du lieu dung chung cho nhieu test case ─────────────────
    private Role guestRole;

    /**
     * Chay TRUOC MOI test case (@Test). Dung de tao du lieu "sach"
     * cho tung test, dam bao cac test doc lap voi nhau.
     */
    @BeforeEach
    void setUp() {
        guestRole = new Role();
        guestRole.setId(1L);
        guestRole.setName(RoleName.ROLE_GUEST);
    }

    // ═══════════════════════════════════════════════════════════
    //   NHOM TEST: DANG KY TAI KHOAN (register)
    // ═══════════════════════════════════════════════════════════
    @Nested
    @DisplayName("register() - Dang ky tai khoan")
    class RegisterTests {

        /**
         * HAPPY PATH: Truong hop ly tuong - email chua ai dung, du lieu hop le.
         *
         * Kiem tra 3 dieu:
         * 1) User duoc luu vao DB voi trang thai UNVERIFIED (chua xac thuc OTP)
         * 2) OTP duoc sinh ra
         * 3) Email chua ma OTP duoc gui di
         */
        @Test
        @DisplayName("Dang ky thanh cong -> user UNVERIFIED + gui OTP")
        void dangKyThanhCong_TaoUserVaGuiOtp() {
            // ── ARRANGE (Chuan bi du lieu dau vao) ──────────────────
            RegisterRequest request = new RegisterRequest();
            request.setFullName("Nguyen Van A");
            request.setEmail("nguyenvana@gmail.com");
            request.setPassword("MatKhau123");
            request.setPhone("0901234567");

            // Giao "kich ban gia" cho cac mock:
            when(userRepository.findByEmail("nguyenvana@gmail.com")).thenReturn(Optional.empty());
            when(roleRepository.findByName(RoleName.ROLE_GUEST)).thenReturn(Optional.of(guestRole));
            when(passwordEncoder.encode("MatKhau123")).thenReturn("$2a$10$hashedPassword");
            when(userRepository.save(any(User.class))).thenAnswer(invocation -> {
                // Gia lap DB tu sinh ID khi save
                User saved = invocation.getArgument(0);
                saved.setId(100L);
                return saved;
            });
            when(otpService.generate(eq(OtpPurpose.REGISTER), eq("nguyenvana@gmail.com")))
                    .thenReturn("123456");

            // ── ACT (Thuc hien hanh dong can test) ──────────────────
            authService.register(request);

            // ── ASSERT (Kiem tra ket qua) ───────────────────────────

            // 1) Bat user duoc truyen vao userRepository.save() de kiem tra chi tiet
            ArgumentCaptor<User> userCaptor = ArgumentCaptor.forClass(User.class);
            verify(userRepository).save(userCaptor.capture());
            User savedUser = userCaptor.getValue();

            assertThat(savedUser.getFullName()).isEqualTo("Nguyen Van A");
            assertThat(savedUser.getEmail()).isEqualTo("nguyenvana@gmail.com");
            assertThat(savedUser.getPasswordHash()).isEqualTo("$2a$10$hashedPassword");
            assertThat(savedUser.getStatus()).isEqualTo(UserStatus.UNVERIFIED);
            assertThat(savedUser.getRole().getName()).isEqualTo(RoleName.ROLE_GUEST);

            // 2) OTP duoc sinh ra dung purpose va email
            verify(otpService).generate(OtpPurpose.REGISTER, "nguyenvana@gmail.com");

            // 3) Email OTP duoc gui
            verify(emailService).sendOtpEmail("nguyenvana@gmail.com", "Nguyen Van A", "123456");
        }

        /**
         * EDGE CASE: Email co khoang trang va viet hoa -> can duoc trim + lowercase.
         * Day la chi tiet nho nhung quan trong de tranh trung email.
         */
        @Test
        @DisplayName("Email co khoang trang/viet hoa -> trim va lowercase truoc khi kiem tra")
        void dangKy_EmailDuocChuanHoa() {
            RegisterRequest request = new RegisterRequest();
            request.setFullName("Test User");
            request.setEmail("  NguYeN@Gmail.COM  ");
            request.setPassword("MatKhau123");

            when(userRepository.findByEmail("nguyen@gmail.com")).thenReturn(Optional.empty());
            when(roleRepository.findByName(RoleName.ROLE_GUEST)).thenReturn(Optional.of(guestRole));
            when(passwordEncoder.encode(anyString())).thenReturn("hash");
            when(userRepository.save(any(User.class))).thenAnswer(i -> {
                User u = i.getArgument(0);
                u.setId(1L);
                return u;
            });
            when(otpService.generate(anyString(), anyString())).thenReturn("111111");

            authService.register(request);

            // Kiem tra email da duoc chuan hoa truoc khi lay tai khoan ton tai
            verify(userRepository).findByEmail("nguyen@gmail.com");
        }

        /**
         * SAD PATH: Email da co nguoi dung -> nem EmailAlreadyExistsException.
         * Quan trong: khong duoc tao user hay gui OTP!
         */
        @Test
        @DisplayName("Email da ton tai nhung van chua xac thuc -> cap nhat lai va gui OTP moi")
        void dangKy_EmailDangChoXacThuc_CapNhatVaGuiLaiOtp() {
            RegisterRequest request = new RegisterRequest();
            request.setFullName("Pending User");
            request.setEmail("pending@gmail.com");
            request.setPassword("NewPassword123");
            request.setPhone("0911222333");

            User pendingUser = User.builder()
                    .fullName("Old Name")
                    .email("pending@gmail.com")
                    .passwordHash("oldhash")
                    .phone("0900000000")
                    .status(UserStatus.UNVERIFIED)
                    .role(guestRole)
                    .build();
            pendingUser.setId(999L);

            when(userRepository.findByEmail("pending@gmail.com")).thenReturn(Optional.of(pendingUser));
            when(roleRepository.findByName(RoleName.ROLE_GUEST)).thenReturn(Optional.of(guestRole));
            when(passwordEncoder.encode("NewPassword123")).thenReturn("newhash");
            when(userRepository.save(any(User.class))).thenAnswer(invocation -> invocation.getArgument(0));
            when(otpService.generate(eq(OtpPurpose.REGISTER), eq("pending@gmail.com"))).thenReturn("888888");

            authService.register(request);

            assertThat(pendingUser.getFullName()).isEqualTo("Pending User");
            assertThat(pendingUser.getPasswordHash()).isEqualTo("newhash");
            assertThat(pendingUser.getStatus()).isEqualTo(UserStatus.UNVERIFIED);
            verify(emailService).sendOtpEmail("pending@gmail.com", "Pending User", "888888");
        }

        @Test
        @DisplayName("Email da ton tai va da active -> nem EmailAlreadyExistsException")
        void dangKyThatBai_EmailDaTonTai() {
            RegisterRequest request = new RegisterRequest();
            request.setFullName("Duplicate User");
            request.setEmail("exists@gmail.com");
            request.setPassword("MatKhau123");

            User activeUser = User.builder()
                    .fullName("Duplicate User")
                    .email("exists@gmail.com")
                    .passwordHash("hash")
                    .phone("0900000000")
                    .status(UserStatus.ACTIVE)
                    .role(guestRole)
                    .build();
            activeUser.setId(5L);

            when(userRepository.findByEmail("exists@gmail.com")).thenReturn(Optional.of(activeUser));

            assertThatThrownBy(() -> authService.register(request))
                    .isInstanceOf(EmailAlreadyExistsException.class);

            verify(userRepository, never()).save(any());
            verify(otpService, never()).generate(anyString(), anyString());
            verify(emailService, never()).sendOtpEmail(anyString(), anyString(), anyString());
        }
    }

    // ═══════════════════════════════════════════════════════════
    //   NHOM TEST: DANG NHAP (login)
    // ═══════════════════════════════════════════════════════════
    @Nested
    @DisplayName("login() - Dang nhap")
    class LoginTests {

        /**
         * Tao mot User mau de dung chung cho cac test case dang nhap.
         * Method nay giup tranh lap code (DRY = Don't Repeat Yourself).
         */
        private User taoUserActive() {
            User user = User.builder()
                    .fullName("Nguyen Van B")
                    .email("nguyenvanb@gmail.com")
                    .passwordHash("$2a$10$hashedCorrectPassword")
                    .status(UserStatus.ACTIVE)
                    .role(guestRole)
                    .build();
            user.setId(200L);
            return user;
        }

        @Test
        @DisplayName("Dang nhap thanh cong -> tra ve AuthResponse co day du thong tin")
        void dangNhapThanhCong() {
            User user = taoUserActive();
            LoginRequest request = new LoginRequest();
            request.setEmail("nguyenvanb@gmail.com");
            request.setPassword("DungMatKhau");

            // Mock kich ban
            when(userRepository.findByEmail("nguyenvanb@gmail.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("DungMatKhau", "$2a$10$hashedCorrectPassword")).thenReturn(true);
            when(jwtTokenProvider.generateAccessToken(200L, "nguyenvanb@gmail.com", "ROLE_GUEST"))
                    .thenReturn("access-token-xyz");
            when(jwtTokenProvider.generateRefreshToken(200L, "nguyenvanb@gmail.com", "ROLE_GUEST"))
                    .thenReturn("refresh-token-abc");

            // Thuc hien dang nhap
            AuthResponse response = authService.login(request);

            // Kiem tra ket qua tra ve
            assertThat(response.getAccessToken()).isEqualTo("access-token-xyz");
            assertThat(response.getRefreshToken()).isEqualTo("refresh-token-abc");
            assertThat(response.getTokenType()).isEqualTo("Bearer");
            assertThat(response.getUserId()).isEqualTo(200L);
            assertThat(response.getFullName()).isEqualTo("Nguyen Van B");
            assertThat(response.getEmail()).isEqualTo("nguyenvanb@gmail.com");
            assertThat(response.getRole()).isEqualTo("ROLE_GUEST");
        }

        @Test
        @DisplayName("Email khong ton tai -> nem InvalidCredentialsException")
        void dangNhapThatBai_EmailKhongTonTai() {
            LoginRequest request = new LoginRequest();
            request.setEmail("khongtontai@gmail.com");
            request.setPassword("BatKy");

            when(userRepository.findByEmail("khongtontai@gmail.com")).thenReturn(Optional.empty());

            assertThatThrownBy(() -> authService.login(request))
                    .isInstanceOf(InvalidCredentialsException.class);
        }

        @Test
        @DisplayName("Mat khau sai -> nem InvalidCredentialsException")
        void dangNhapThatBai_SaiMatKhau() {
            User user = taoUserActive();
            LoginRequest request = new LoginRequest();
            request.setEmail("nguyenvanb@gmail.com");
            request.setPassword("SaiMatKhau");

            when(userRepository.findByEmail("nguyenvanb@gmail.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("SaiMatKhau", "$2a$10$hashedCorrectPassword")).thenReturn(false);

            assertThatThrownBy(() -> authService.login(request))
                    .isInstanceOf(InvalidCredentialsException.class);

            // Khong duoc tao token khi mat khau sai
            verify(jwtTokenProvider, never()).generateAccessToken(any(), anyString(), anyString());
        }

        @Test
        @DisplayName("Tai khoan chua xac thuc OTP (UNVERIFIED) -> nem AccountNotVerifiedException")
        void dangNhapThatBai_TaiKhoanChuaXacThuc() {
            User user = taoUserActive();
            user.setStatus(UserStatus.UNVERIFIED);  // THAY DOI: chua xac thuc

            LoginRequest request = new LoginRequest();
            request.setEmail("nguyenvanb@gmail.com");
            request.setPassword("DungMatKhau");

            when(userRepository.findByEmail("nguyenvanb@gmail.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("DungMatKhau", "$2a$10$hashedCorrectPassword")).thenReturn(true);

            assertThatThrownBy(() -> authService.login(request))
                    .isInstanceOf(AccountNotVerifiedException.class);
        }

        @Test
        @DisplayName("Tai khoan bi khoa (LOCKED) -> nem AccountLockedException")
        void dangNhapThatBai_TaiKhoanBiKhoa() {
            User user = taoUserActive();
            user.setStatus(UserStatus.LOCKED);  // THAY DOI: bi khoa

            LoginRequest request = new LoginRequest();
            request.setEmail("nguyenvanb@gmail.com");
            request.setPassword("DungMatKhau");

            when(userRepository.findByEmail("nguyenvanb@gmail.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("DungMatKhau", "$2a$10$hashedCorrectPassword")).thenReturn(true);

            assertThatThrownBy(() -> authService.login(request))
                    .isInstanceOf(AccountLockedException.class);
        }
    }

    // ═══════════════════════════════════════════════════════════
    //   NHOM TEST: XAC THUC OTP DANG KY (verifyRegistrationOtp)
    // ═══════════════════════════════════════════════════════════
    @Nested
    @DisplayName("verifyRegistrationOtp() - Xac thuc OTP")
    class VerifyOtpTests {

        @Test
        @DisplayName("OTP dung -> user chuyen trang thai tu UNVERIFIED sang ACTIVE")
        void xacThucOtpThanhCong() {
            User user = User.builder()
                    .fullName("OTP User")
                    .email("otp@gmail.com")
                    .passwordHash("hash")
                    .status(UserStatus.UNVERIFIED)
                    .role(guestRole)
                    .build();
            user.setId(300L);

            // otpService.verify() khong throw -> OTP dung
            // (Mockito mac dinh: void method khong lam gi ca = khong throw)
            when(userRepository.findByEmail("otp@gmail.com")).thenReturn(Optional.of(user));
            when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));

            authService.verifyRegistrationOtp("otp@gmail.com", "123456");

            // Kiem tra: OTP duoc verify dung
            verify(otpService).verify(OtpPurpose.REGISTER, "otp@gmail.com", "123456");

            // Kiem tra: user duoc chuyen sang ACTIVE
            ArgumentCaptor<User> captor = ArgumentCaptor.forClass(User.class);
            verify(userRepository).save(captor.capture());
            assertThat(captor.getValue().getStatus()).isEqualTo(UserStatus.ACTIVE);
        }
    }

    // ═══════════════════════════════════════════════════════════
    //   NHOM TEST: GUI LAI OTP (resendOtp)
    // ═══════════════════════════════════════════════════════════
    @Nested
    @DisplayName("resendOtp() - Gui lai OTP")
    class ResendOtpTests {

        @Test
        @DisplayName("User UNVERIFIED -> gui lai OTP thanh cong")
        void guiLaiOtp_UserChuaXacThuc() {
            User user = User.builder()
                    .fullName("Resend User")
                    .email("resend@gmail.com")
                    .passwordHash("hash")
                    .status(UserStatus.UNVERIFIED)
                    .role(guestRole)
                    .build();
            user.setId(400L);

            when(userRepository.findByEmail("resend@gmail.com")).thenReturn(Optional.of(user));
            when(otpService.generate(OtpPurpose.REGISTER, "resend@gmail.com")).thenReturn("654321");

            authService.resendOtp("resend@gmail.com");

            verify(otpService).generate(OtpPurpose.REGISTER, "resend@gmail.com");
            verify(emailService).sendOtpEmail("resend@gmail.com", "Resend User", "654321");
        }

        @Test
        @DisplayName("User da ACTIVE -> khong gui OTP (bo qua im lang)")
        void guiLaiOtp_UserDaActive_KhongGui() {
            User user = User.builder()
                    .fullName("Active User")
                    .email("active@gmail.com")
                    .passwordHash("hash")
                    .status(UserStatus.ACTIVE)  // Da kich hoat roi
                    .role(guestRole)
                    .build();
            user.setId(500L);

            when(userRepository.findByEmail("active@gmail.com")).thenReturn(Optional.of(user));

            authService.resendOtp("active@gmail.com");

            // KHONG gui OTP cho user da active
            verify(otpService, never()).generate(anyString(), anyString());
            verify(emailService, never()).sendOtpEmail(anyString(), anyString(), anyString());
        }

        @Test
        @DisplayName("Gui email OTP that bai -> nem EmailDeliveryException va huy OTP")
        void guiLaiOtp_EmailThatBai_BaoLoiVaHuyOtp() {
            User user = User.builder()
                    .fullName("Resend User")
                    .email("fail@gmail.com")
                    .passwordHash("hash")
                    .status(UserStatus.UNVERIFIED)
                    .role(guestRole)
                    .build();
            user.setId(401L);

            when(userRepository.findByEmail("fail@gmail.com")).thenReturn(Optional.of(user));
            when(otpService.generate(OtpPurpose.REGISTER, "fail@gmail.com")).thenReturn("111222");
            org.mockito.Mockito.doThrow(new EmailDeliveryException(new RuntimeException("smtp down")))
                    .when(emailService).sendOtpEmail("fail@gmail.com", "Resend User", "111222");

            assertThatThrownBy(() -> authService.resendOtp("fail@gmail.com"))
                    .isInstanceOf(EmailDeliveryException.class);

            verify(otpService).invalidate(OtpPurpose.REGISTER, "fail@gmail.com");
        }

        @Test
        @DisplayName("Dang ky nhung gui email that bai -> nem loi, huy OTP")
        void dangKy_EmailThatBai_BaoLoi() {
            RegisterRequest request = new RegisterRequest();
            request.setFullName("New User");
            request.setEmail("newfail@gmail.com");
            request.setPassword("MatKhau123");

            when(userRepository.findByEmail("newfail@gmail.com")).thenReturn(Optional.empty());
            when(roleRepository.findByName(RoleName.ROLE_GUEST)).thenReturn(Optional.of(guestRole));
            when(passwordEncoder.encode("MatKhau123")).thenReturn("hash");
            when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));
            when(otpService.generate(OtpPurpose.REGISTER, "newfail@gmail.com")).thenReturn("333444");
            org.mockito.Mockito.doThrow(new EmailDeliveryException(new RuntimeException("smtp down")))
                    .when(emailService).sendOtpEmail("newfail@gmail.com", "New User", "333444");

            assertThatThrownBy(() -> authService.register(request))
                    .isInstanceOf(EmailDeliveryException.class);

            verify(otpService).invalidate(OtpPurpose.REGISTER, "newfail@gmail.com");
        }
    }

    // ═══════════════════════════════════════════════════════════
    //   NHOM TEST: QUEN / DAT LAI MAT KHAU
    // ═══════════════════════════════════════════════════════════
    @Nested
    @DisplayName("forgotPassword() / resetPassword()")
    class PasswordResetTests {

        private User activeUser() {
            User user = User.builder()
                    .fullName("Reset User")
                    .email("reset@gmail.com")
                    .passwordHash("oldhash")
                    .status(UserStatus.ACTIVE)
                    .role(guestRole)
                    .build();
            user.setId(700L);
            return user;
        }

        @Test
        @DisplayName("Tai khoan ACTIVE -> gui OTP dat lai mat khau")
        void quenMatKhau_GuiOtp() {
            when(userRepository.findByEmail("reset@gmail.com")).thenReturn(Optional.of(activeUser()));
            when(otpService.generate(OtpPurpose.RESET_PASSWORD, "reset@gmail.com")).thenReturn("246810");

            authService.forgotPassword("  Reset@Gmail.com ");

            verify(emailService).sendPasswordResetEmail("reset@gmail.com", "Reset User", "246810");
        }

        @Test
        @DisplayName("Email khong ton tai -> khong gui, khong bao loi")
        void quenMatKhau_EmailKhongTonTai() {
            when(userRepository.findByEmail("none@gmail.com")).thenReturn(Optional.empty());

            authService.forgotPassword("none@gmail.com");

            verify(otpService, never()).generate(anyString(), anyString());
            verify(emailService, never()).sendPasswordResetEmail(anyString(), anyString(), anyString());
        }

        @Test
        @DisplayName("Tai khoan UNVERIFIED -> khong gui OTP dat lai")
        void quenMatKhau_ChuaXacThuc() {
            User user = activeUser();
            user.setStatus(UserStatus.UNVERIFIED);
            when(userRepository.findByEmail("reset@gmail.com")).thenReturn(Optional.of(user));

            authService.forgotPassword("reset@gmail.com");

            verify(emailService, never()).sendPasswordResetEmail(anyString(), anyString(), anyString());
        }

        @Test
        @DisplayName("Gui email that bai -> nem EmailDeliveryException va huy OTP")
        void quenMatKhau_EmailThatBai() {
            when(userRepository.findByEmail("reset@gmail.com")).thenReturn(Optional.of(activeUser()));
            when(otpService.generate(OtpPurpose.RESET_PASSWORD, "reset@gmail.com")).thenReturn("246810");
            org.mockito.Mockito.doThrow(new EmailDeliveryException(new RuntimeException("smtp down")))
                    .when(emailService).sendPasswordResetEmail("reset@gmail.com", "Reset User", "246810");

            assertThatThrownBy(() -> authService.forgotPassword("reset@gmail.com"))
                    .isInstanceOf(EmailDeliveryException.class);

            verify(otpService).invalidate(OtpPurpose.RESET_PASSWORD, "reset@gmail.com");
        }

        @Test
        @DisplayName("OTP dung -> doi mat khau")
        void datLaiMatKhau_Thanhcong() {
            User user = activeUser();
            when(userRepository.findByEmail("reset@gmail.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.encode("MatKhauMoi123")).thenReturn("newhash");

            authService.resetPassword("reset@gmail.com", "246810", "MatKhauMoi123");

            verify(otpService).verify(OtpPurpose.RESET_PASSWORD, "reset@gmail.com", "246810");
            assertThat(user.getPasswordHash()).isEqualTo("newhash");
            verify(userRepository).save(user);
        }

        @Test
        @DisplayName("OTP sai -> khong doi mat khau")
        void datLaiMatKhau_OtpSai() {
            org.mockito.Mockito.doThrow(new com.hotel.booking.common.exception.InvalidOtpException(4))
                    .when(otpService).verify(OtpPurpose.RESET_PASSWORD, "reset@gmail.com", "000000");

            assertThatThrownBy(() -> authService.resetPassword("reset@gmail.com", "000000", "MatKhauMoi123"))
                    .isInstanceOf(com.hotel.booking.common.exception.InvalidOtpException.class);

            verify(userRepository, never()).save(any());
        }
    }

    // ═══════════════════════════════════════════════════════════
    //   NHOM TEST: DOI MAT KHAU / HO SO / GIOI HAN DANG NHAP / THU HOI TOKEN
    // ═══════════════════════════════════════════════════════════
    @Nested
    @DisplayName("Tai khoan: doi mat khau, ho so, khoa tam, thu hoi token")
    class AccountTests {

        private User activeUser() {
            User user = User.builder()
                    .fullName("Acc User")
                    .email("acc@gmail.com")
                    .passwordHash("oldhash")
                    .phone("0900000000")
                    .status(UserStatus.ACTIVE)
                    .role(guestRole)
                    .build();
            user.setId(800L);
            return user;
        }

        @Test
        @DisplayName("Doi mat khau dung -> luu hash moi, dat moc thu hoi token, tra token moi")
        void doiMatKhau_ThanhCong() {
            User user = activeUser();
            when(userRepository.findById(800L)).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("CuMatKhau1", "oldhash")).thenReturn(true);
            when(passwordEncoder.matches("MoiMatKhau1", "oldhash")).thenReturn(false);
            when(passwordEncoder.encode("MoiMatKhau1")).thenReturn("newhash");
            when(jwtTokenProvider.generateAccessToken(800L, "acc@gmail.com", "ROLE_GUEST")).thenReturn("acc");
            when(jwtTokenProvider.generateRefreshToken(800L, "acc@gmail.com", "ROLE_GUEST")).thenReturn("ref");

            var response = authService.changePassword(800L, "CuMatKhau1", "MoiMatKhau1");

            assertThat(user.getPasswordHash()).isEqualTo("newhash");
            assertThat(user.getPasswordChangedAt()).isNotNull();
            assertThat(response.getAccessToken()).isEqualTo("acc");
            verify(userRepository).save(user);
        }

        @Test
        @DisplayName("Mat khau hien tai sai -> 401, khong doi")
        void doiMatKhau_SaiMatKhauCu() {
            User user = activeUser();
            when(userRepository.findById(800L)).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("Sai", "oldhash")).thenReturn(false);

            assertThatThrownBy(() -> authService.changePassword(800L, "Sai", "MoiMatKhau1"))
                    .isInstanceOf(com.hotel.booking.common.exception.InvalidCredentialsException.class);
            verify(userRepository, never()).save(any());
        }

        @Test
        @DisplayName("Mat khau moi trung mat khau cu -> 400")
        void doiMatKhau_TrungMatKhauCu() {
            User user = activeUser();
            when(userRepository.findById(800L)).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("CuMatKhau1", "oldhash")).thenReturn(true);

            assertThatThrownBy(() -> authService.changePassword(800L, "CuMatKhau1", "CuMatKhau1"))
                    .isInstanceOf(com.hotel.booking.common.exception.BadRequestException.class);
        }

        @Test
        @DisplayName("Cap nhat ho so: trim ten, so dien thoai rong thanh null")
        void capNhatHoSo() {
            User user = activeUser();
            when(userRepository.findById(800L)).thenReturn(Optional.of(user));
            when(userRepository.save(any(User.class))).thenAnswer(i -> i.getArgument(0));

            User saved = authService.updateProfile(800L, "  Ten Moi ", " ");

            assertThat(saved.getFullName()).isEqualTo("Ten Moi");
            assertThat(saved.getPhone()).isNull();
        }

        @Test
        @DisplayName("Dang nhap sai mat khau -> ghi nhan that bai")
        void dangNhapSai_GhiNhan() {
            User user = activeUser();
            when(userRepository.findByEmail("acc@gmail.com")).thenReturn(Optional.of(user));
            when(passwordEncoder.matches("sai", "oldhash")).thenReturn(false);
            LoginRequest request = new LoginRequest();
            request.setEmail("acc@gmail.com");
            request.setPassword("sai");

            assertThatThrownBy(() -> authService.login(request))
                    .isInstanceOf(com.hotel.booking.common.exception.InvalidCredentialsException.class);
            verify(loginAttemptService).recordFailure("acc@gmail.com");
        }

        @Test
        @DisplayName("Dang bi khoa tam -> chan truoc khi kiem tra mat khau")
        void dangNhap_BiKhoaTam() {
            org.mockito.Mockito.doThrow(new com.hotel.booking.common.exception.TooManyLoginAttemptsException(600))
                    .when(loginAttemptService).checkAllowed("acc@gmail.com");
            LoginRequest request = new LoginRequest();
            request.setEmail("acc@gmail.com");
            request.setPassword("bat-ky");

            assertThatThrownBy(() -> authService.login(request))
                    .isInstanceOf(com.hotel.booking.common.exception.TooManyLoginAttemptsException.class);
            verify(userRepository, never()).findByEmail(anyString());
        }

        @Test
        @DisplayName("Refresh bang token cap truoc khi doi mat khau -> bi tu choi")
        void refresh_TokenCu_BiThuHoi() {
            User user = activeUser();
            user.setPasswordChangedAt(java.time.Instant.now());
            when(jwtTokenProvider.parseAndValidate("old-refresh", "REFRESH"))
                    .thenReturn(new com.hotel.booking.security.JwtTokenProvider.JwtPrincipal(
                            800L, "acc@gmail.com", "ROLE_GUEST", java.time.Instant.now().minusSeconds(3600)));
            when(userRepository.findById(800L)).thenReturn(Optional.of(user));

            assertThatThrownBy(() -> authService.refresh("old-refresh"))
                    .isInstanceOf(com.hotel.booking.common.exception.InvalidTokenException.class);
        }
    }
}
