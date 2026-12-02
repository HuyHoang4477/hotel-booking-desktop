package com.hotel.booking.booking.dto;

import java.math.BigDecimal;
import java.time.Instant;

public record CancellationQuote(BigDecimal fee, Instant freeUntil, Instant cancelUntil) {}
