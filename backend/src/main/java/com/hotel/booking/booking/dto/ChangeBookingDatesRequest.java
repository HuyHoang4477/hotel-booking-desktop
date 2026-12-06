package com.hotel.booking.booking.dto;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;

public record ChangeBookingDatesRequest(@NotNull LocalDate checkIn, @NotNull LocalDate checkOut) {}
