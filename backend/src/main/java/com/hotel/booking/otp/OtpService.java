package com.hotel.booking.otp;

import com.hotel.booking.common.exception.InvalidOtpException;
import com.hotel.booking.common.exception.OtpExpiredException;
import com.hotel.booking.common.exception.OtpMaxAttemptsExceededException;
import com.hotel.booking.common.exception.OtpResendCooldownException;
import com.hotel.booking.config.OtpProperties;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.List;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Service;

/**
 * Quan ly OTP hoan toan trong Redis (khong tao entity DB) vi vong doi rat
 * ngan - xem muc 14.2 tai lieu thiet ke.
 *
 * Key chinh:  otp:{purpose}:{email}      value = "{code}:{attemptCount}"  TTL = ttlSeconds
 * Key cooldown: otp:cooldown:{purpose}:{email}  value = "1"               TTL = resendCooldownSeconds
 */
@Service
public class OtpService {

    private static final String OTP_KEY_PREFIX = "otp:";
    private static final String COOLDOWN_KEY_PREFIX = "otp:cooldown:";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final DefaultRedisScript<Long> VERIFY_SCRIPT = new DefaultRedisScript<>(
            """
            local val = redis.call('GET', KEYS[1])
            if not val then return -1 end
            local sep = string.find(val, ':', 1, true)
            local code = sep and string.sub(val, 1, sep - 1) or val
            local attempts = sep and tonumber(string.sub(val, sep + 1)) or 0
            if code == ARGV[1] then
                redis.call('DEL', KEYS[1])
                return 0
            end
            attempts = attempts + 1
            local maxAttempts = tonumber(ARGV[2])
            if attempts >= maxAttempts then
                redis.call('DEL', KEYS[1])
                return -2
            end
            local ttl = redis.call('PTTL', KEYS[1])
            if ttl <= 0 then
                redis.call('DEL', KEYS[1])
                return -1
            end
            redis.call('SET', KEYS[1], code .. ':' .. attempts, 'PX', ttl)
            return maxAttempts - attempts
            """,
            Long.class
    );

    private final StringRedisTemplate redisTemplate;
    private final OtpProperties otpProperties;

    public OtpService(StringRedisTemplate redisTemplate, OtpProperties otpProperties) {
        this.redisTemplate = redisTemplate;
        this.otpProperties = otpProperties;
    }

    /**
     * Sinh OTP moi va luu vao Redis. KHONG tu gui email o day - tach rieng
     * de OtpService chi lo phan luu tru/kiem tra, con AuthService dieu phoi
     * goi EmailService (giu single responsibility, de test).
     *
     * @return ma OTP 6 so vua sinh, de caller truyen cho EmailService gui di
     */
    public String generate(String purpose, String email) {
        String cooldownKey = cooldownKey(purpose, email);
        Boolean acquired = redisTemplate.opsForValue().setIfAbsent(
                cooldownKey, "1", Duration.ofSeconds(otpProperties.getResendCooldownSeconds()));
        if (!Boolean.TRUE.equals(acquired)) {
            Long ttl = redisTemplate.getExpire(cooldownKey);
            throw new OtpResendCooldownException(ttl != null && ttl > 0 ? ttl : otpProperties.getResendCooldownSeconds());
        }

        String code = String.format("%06d", RANDOM.nextInt(1_000_000));
        String otpKey = otpKey(purpose, email);

        redisTemplate.opsForValue().set(otpKey, code + ":0", Duration.ofSeconds(otpProperties.getTtlSeconds()));

        return code;
    }

    /**
     * Xac thuc OTP nguyen tu bang Lua script trong Redis.
     * Neu dung -> xoa key va tra ve (khong throw).
     * Neu sai -> tang attemptCount (giu nguyen TTL con lai) roi throw loi phu hop.
     */
    public void verify(String purpose, String email, String submittedCode) {
        String otpKey = otpKey(purpose, email);
        Long result = redisTemplate.execute(
                VERIFY_SCRIPT,
                List.of(otpKey),
                submittedCode,
                String.valueOf(otpProperties.getMaxAttempts())
        );

        if (result == null || result == -1L) {
            throw new OtpExpiredException();
        }
        if (result == 0L) {
            return;
        }
        if (result == -2L) {
            throw new OtpMaxAttemptsExceededException();
        }
        throw new InvalidOtpException(result.intValue());
    }

    /** Huy OTP va cooldown (dung khi gui email that bai de nguoi dung duoc thu lai ngay). */
    public void invalidate(String purpose, String email) {
        redisTemplate.delete(otpKey(purpose, email));
        redisTemplate.delete(cooldownKey(purpose, email));
    }

    private String otpKey(String purpose, String email) {
        return OTP_KEY_PREFIX + purpose + ":" + email;
    }

    private String cooldownKey(String purpose, String email) {
        return COOLDOWN_KEY_PREFIX + purpose + ":" + email;
    }
}