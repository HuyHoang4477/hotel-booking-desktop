package com.hotel.booking.common.exception;

import org.springframework.http.HttpStatus;

public class TooManyLoginAttemptsException extends ApiException {
    public TooManyLoginAttemptsException(long secondsRemaining) {
        super(HttpStatus.TOO_MANY_REQUESTS,
                "Dang nhap sai qua nhieu lan. Vui long thu lai sau " + Math.max(1, (secondsRemaining + 59) / 60) + " phut");
    }
}
