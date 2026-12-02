package com.hotel.booking.payment.event;

import java.math.BigDecimal;

public record BookingCancelledEvent(Long bookingId, BigDecimal fee) {}
