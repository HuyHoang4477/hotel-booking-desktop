package com.hotel.booking.auth;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.hotel.booking.common.exception.TooManyLoginAttemptsException;
import java.time.Duration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.junit.jupiter.MockitoSettings;
import org.mockito.quality.Strictness;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class LoginAttemptServiceTest {

    @Mock private StringRedisTemplate redis;
    @Mock private ValueOperations<String, String> ops;
    private LoginAttemptService service;

    @BeforeEach
    void setUp() {
        when(redis.opsForValue()).thenReturn(ops);
        service = new LoginAttemptService(redis, 5, 900);
    }

    @Test
    void duoiNguong_chophep() {
        when(ops.get("login:fail:a@b.com")).thenReturn("4");
        assertThatCode(() -> service.checkAllowed("a@b.com")).doesNotThrowAnyException();
    }

    @Test
    void daDuNguong_chan() {
        when(ops.get("login:fail:a@b.com")).thenReturn("5");
        when(redis.getExpire("login:fail:a@b.com")).thenReturn(600L);
        assertThatThrownBy(() -> service.checkAllowed("a@b.com"))
                .isInstanceOf(TooManyLoginAttemptsException.class);
    }

    @Test
    void thatBaiDauTien_datHanKhoa() {
        when(ops.increment("login:fail:a@b.com")).thenReturn(1L);
        service.recordFailure("a@b.com");
        verify(redis).expire("login:fail:a@b.com", Duration.ofSeconds(900));
    }

    @Test
    void thanhCong_xoaBoDem() {
        service.clear("a@b.com");
        verify(redis).delete("login:fail:a@b.com");
    }
}
