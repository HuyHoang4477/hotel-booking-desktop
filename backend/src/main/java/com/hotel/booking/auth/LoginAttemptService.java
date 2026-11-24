package com.hotel.booking.auth;

import com.hotel.booking.common.exception.TooManyLoginAttemptsException;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

/**
 * Gioi han so lan dang nhap sai theo email (Redis, TTL = thoi gian khoa).
 * Dem ca email khong ton tai de khong lo thong tin tai khoan.
 */
@Service
public class LoginAttemptService {

    private static final String KEY_PREFIX = "login:fail:";

    private final StringRedisTemplate redisTemplate;
    private final int maxFailures;
    private final Duration lockDuration;

    public LoginAttemptService(StringRedisTemplate redisTemplate,
                               @Value("${app.login.max-failures:5}") int maxFailures,
                               @Value("${app.login.lock-seconds:900}") long lockSeconds) {
        this.redisTemplate = redisTemplate;
        this.maxFailures = maxFailures;
        this.lockDuration = Duration.ofSeconds(lockSeconds);
    }

    /** Nem TooManyLoginAttemptsException neu email dang bi khoa tam thoi. */
    public void checkAllowed(String email) {
        String value = redisTemplate.opsForValue().get(KEY_PREFIX + email);
        if (value != null && Integer.parseInt(value) >= maxFailures) {
            Long ttl = redisTemplate.getExpire(KEY_PREFIX + email);
            throw new TooManyLoginAttemptsException(ttl == null || ttl < 0 ? lockDuration.toSeconds() : ttl);
        }
    }

    public void recordFailure(String email) {
        String key = KEY_PREFIX + email;
        Long count = redisTemplate.opsForValue().increment(key);
        if (count != null && count == 1L) {
            redisTemplate.expire(key, lockDuration);
        }
    }

    public void clear(String email) {
        redisTemplate.delete(KEY_PREFIX + email);
    }
}
