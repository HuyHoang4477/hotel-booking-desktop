package com.hotel.booking.config;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.LocalTime;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

@Getter
@Setter
@Validated
@Component
@ConfigurationProperties(prefix = "app.booking")
public class BookingProperties {

    /** So phut giu cho (Redis lock + Booking PENDING_PAYMENT) truoc khi tu dong het han */
    private long holdDurationMinutes = 10;

    @Min(0)
    private long freeCancellationHours = 24;

    @Min(0)
    @Max(100)
    private int lateCancellationPercent = 20;

    private LocalTime checkInTime = LocalTime.of(14, 0);

    /** Chu ky (giay) BookingExpirationScheduler quet booking het han */
    private long expirationScanIntervalSeconds = 60;
}
