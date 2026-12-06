package com.hotel.booking.otp;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.hotel.booking.common.exception.InvalidOtpException;
import com.hotel.booking.common.exception.OtpExpiredException;
import com.hotel.booking.common.exception.OtpMaxAttemptsExceededException;
import com.hotel.booking.common.exception.OtpResendCooldownException;
import com.hotel.booking.config.OtpProperties;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.core.script.RedisScript;

/**
 * ===================================================================
 *   UNIT TEST cho OtpService (Quan ly OTP trong Redis)
 * ===================================================================
 *
 *  OtpService quan ly TOAN BO vong doi cua ma OTP:
 *  - generate()  = Sinh ma OTP 6 so, luu vao Redis voi TTL
 *  - verify()    = Kiem tra OTP nhap vao co dung khong
 *
 *  Co che bao ve:
 *  1. COOLDOWN   = Sau khi gui OTP, phai doi X giay moi gui lai (chong spam)
 *  2. MAX ATTEMPT = Nhap sai qua N lan -> xoa OTP, bat dang ky lai
 *  3. TTL        = OTP het han sau Y giay (key tu xoa trong Redis)
 *
 *  Du lieu trong Redis:
 *  - Key OTP:      otp:{purpose}:{email}     value = "{code}:{attemptCount}"
 *  - Key cooldown: otp:cooldown:{purpose}:{email}  value = "1"
 *
 *  Vi du: otp:register:test@gmail.com = "123456:2" (OTP la 123456, da nhap sai 2 lan)
 * ===================================================================
 */
@ExtendWith(MockitoExtension.class)
class OtpServiceTest {

    @Mock private StringRedisTemplate redisTemplate;
    @Mock private ValueOperations<String, String> valueOperations;
    @Mock private OtpProperties otpProperties;

    @InjectMocks private OtpService otpService;

    private static final String PURPOSE = OtpPurpose.REGISTER;
    private static final String EMAIL = "test@gmail.com";
    private static final String OTP_KEY = "otp:register:test@gmail.com";
    private static final String COOLDOWN_KEY = "otp:cooldown:register:test@gmail.com";

    void setUp() {
        // StringRedisTemplate.opsForValue() tra ve ValueOperations mock
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
    }

    // ═══════════════════════════════════════════════════════════
    //   NHOM TEST: SINH OTP (generate)
    // ═══════════════════════════════════════════════════════════
    @Nested
    @DisplayName("generate() - Sinh OTP moi")
    class GenerateTests {

        @Test
        @DisplayName("Sinh OTP thanh cong -> tra ve ma 6 so, luu vao Redis")
        void sinhOtpThanhCong() {
            setUp();
            when(otpProperties.getResendCooldownSeconds()).thenReturn(60L);
            when(otpProperties.getTtlSeconds()).thenReturn(300L);
            when(valueOperations.setIfAbsent(eq(COOLDOWN_KEY), eq("1"), eq(Duration.ofSeconds(60))))
                    .thenReturn(true);

            String otp = otpService.generate(PURPOSE, EMAIL);

            assertThat(otp).matches("\\d{6}");
            verify(valueOperations).set(
                    eq(OTP_KEY),
                    eq(otp + ":0"),
                    eq(Duration.ofSeconds(300)));
            verify(valueOperations).setIfAbsent(
                    eq(COOLDOWN_KEY),
                    eq("1"),
                    eq(Duration.ofSeconds(60)));
        }

        @Test
        @DisplayName("Con trong thoi gian cooldown -> nem OtpResendCooldownException")
        void sinhOtp_ConCooldown() {
            setUp();
            when(otpProperties.getResendCooldownSeconds()).thenReturn(60L);
            when(valueOperations.setIfAbsent(eq(COOLDOWN_KEY), eq("1"), eq(Duration.ofSeconds(60))))
                    .thenReturn(false);
            when(redisTemplate.getExpire(COOLDOWN_KEY)).thenReturn(45L);

            assertThatThrownBy(() -> otpService.generate(PURPOSE, EMAIL))
                    .isInstanceOf(OtpResendCooldownException.class);
        }
    }

    // ═══════════════════════════════════════════════════════════
    //   NHOM TEST: XAC THUC OTP (verify)
    // ═══════════════════════════════════════════════════════════
    @Nested
    @DisplayName("verify() - Xac thuc OTP")
    class VerifyTests {

        @Test
        @DisplayName("OTP dung -> KHONG throw (thanh cong)")
        @SuppressWarnings("unchecked")
        void otpDung() {
            when(otpProperties.getMaxAttempts()).thenReturn(5);
            when(redisTemplate.execute(any(RedisScript.class), eq(List.of(OTP_KEY)), eq("123456"), eq("5")))
                    .thenReturn(0L);

            otpService.verify(PURPOSE, EMAIL, "123456");

            verify(redisTemplate).execute(any(RedisScript.class), eq(List.of(OTP_KEY)), eq("123456"), eq("5"));
        }

        @Test
        @DisplayName("OTP da het han (key khong ton tai trong Redis) -> nem OtpExpiredException")
        @SuppressWarnings("unchecked")
        void otpHetHan() {
            when(otpProperties.getMaxAttempts()).thenReturn(5);
            when(redisTemplate.execute(any(RedisScript.class), eq(List.of(OTP_KEY)), eq("123456"), eq("5")))
                    .thenReturn(-1L);

            assertThatThrownBy(() -> otpService.verify(PURPOSE, EMAIL, "123456"))
                    .isInstanceOf(OtpExpiredException.class);
        }

        @Test
        @DisplayName("OTP sai lan 1 (con 4 lan) -> nem InvalidOtpException")
        @SuppressWarnings("unchecked")
        void otpSai_ConLanNhap() {
            when(otpProperties.getMaxAttempts()).thenReturn(5);
            when(redisTemplate.execute(any(RedisScript.class), eq(List.of(OTP_KEY)), eq("999999"), eq("5")))
                    .thenReturn(4L);

            assertThatThrownBy(() -> otpService.verify(PURPOSE, EMAIL, "999999"))
                    .isInstanceOf(InvalidOtpException.class);
        }

        @Test
        @DisplayName("OTP sai lan cuoi cung -> nem OtpMaxAttemptsExceededException")
        @SuppressWarnings("unchecked")
        void otpSai_HetLanNhap() {
            when(otpProperties.getMaxAttempts()).thenReturn(5);
            when(redisTemplate.execute(any(RedisScript.class), eq(List.of(OTP_KEY)), eq("000000"), eq("5")))
                    .thenReturn(-2L);

            assertThatThrownBy(() -> otpService.verify(PURPOSE, EMAIL, "000000"))
                    .isInstanceOf(OtpMaxAttemptsExceededException.class);
        }
    }
}
