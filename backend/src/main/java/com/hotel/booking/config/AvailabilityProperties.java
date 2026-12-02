package com.hotel.booking.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Getter
@Setter
@org.springframework.validation.annotation.Validated
@Component
@ConfigurationProperties(prefix = "app.availability")
public class AvailabilityProperties {

    /** So ngay ke tu hom nay se duoc khoi tao san trong Availability Matrix */
    @jakarta.validation.constraints.Min(1)
    private int initHorizonDays = 365;
}