package com.hotel.booking.common.exception;

import org.springframework.http.HttpStatus;

public class EmailDeliveryException extends ApiException {
    public EmailDeliveryException(Throwable cause) {
        super(HttpStatus.SERVICE_UNAVAILABLE, "Khong gui duoc email xac thuc. Vui long thu lai sau hoac lien he quan tri vien.");
        initCause(cause);
    }
}
