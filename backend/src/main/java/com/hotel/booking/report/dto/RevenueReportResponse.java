package com.hotel.booking.report.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record RevenueReportResponse(
        Long hotelId, String hotelName, String groupBy, LocalDate from, LocalDate to,
        Amounts totals, List<Period> periods) {

    public record Period(String periodLabel, Amounts amounts) {}

    public record Amounts(BigDecimal collected, BigDecimal refunded, BigDecimal net) {
        public static Amounts of(BigDecimal collected, BigDecimal refunded) {
            return new Amounts(collected, refunded, collected.subtract(refunded));
        }
    }
}
