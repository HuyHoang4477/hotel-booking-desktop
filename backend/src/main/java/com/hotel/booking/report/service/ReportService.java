package com.hotel.booking.report.service;

import com.hotel.booking.availability.entity.RoomAvailability;
import com.hotel.booking.availability.repository.RoomAvailabilityRepository;
import com.hotel.booking.common.exception.InvalidDateRangeException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.inventory.entity.Hotel;
import com.hotel.booking.inventory.repository.HotelRepository;
import com.hotel.booking.payment.entity.PaymentStatus;
import com.hotel.booking.payment.entity.RefundStatus;
import com.hotel.booking.payment.repository.PaymentRepository;
import com.hotel.booking.payment.repository.PaymentRepository.MoneyMovement;
import com.hotel.booking.report.dto.OccupancyPeriodDto;
import com.hotel.booking.report.dto.OccupancyReportResponse;
import com.hotel.booking.report.dto.RevenueReportResponse;
import com.hotel.booking.report.dto.RevenueReportResponse.Amounts;
import com.hotel.booking.report.dto.RevenueReportResponse.Period;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Bao cao Ty le lap day (Occupancy Rate Analytics) - diem cong theo yeu cau
 * de bai / muc "Yeu cau dau ra" trong file goc, giup quan ly dua ra chien
 * luoc gia phu hop.
 *
 * occupancy_rate(ky) = tong (total_count - available_count) / tong total_count
 * cong don tren toan bo cac ngay va toan bo RoomType thuoc hotel, trong pham
 * vi ky do (thang/quy/nam).
 */
@Service
public class ReportService {

    private static final ZoneId REPORT_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private final HotelRepository hotelRepository;
    private final RoomAvailabilityRepository availabilityRepository;
    private final PaymentRepository paymentRepository;

    public ReportService(HotelRepository hotelRepository, RoomAvailabilityRepository availabilityRepository,
                         PaymentRepository paymentRepository) {
        this.hotelRepository = hotelRepository;
        this.availabilityRepository = availabilityRepository;
        this.paymentRepository = paymentRepository;
    }

    @Transactional(readOnly = true)
    public OccupancyReportResponse occupancyReport(Long hotelId, ReportGroupBy groupBy, LocalDate from, LocalDate to) {
        Hotel hotel = findReportHotel(hotelId, from, to);

        List<RoomAvailability> rows = availabilityRepository
                .findByRoomType_Hotel_IdAndDateBetweenOrderByDate(hotelId, from, to);

        // Cong don theo tung ky (giu thu tu thoi gian bang LinkedHashMap + sort key truoc khi gop)
        Map<String, long[]> accumulator = new LinkedHashMap<>(); // key -> [totalRoomNights, bookedRoomNights]
        rows.stream()
                .sorted(Comparator.comparing(RoomAvailability::getDate))
                .forEach(ra -> {
                    String key = periodKey(ra.getDate(), groupBy);
                    long[] acc = accumulator.computeIfAbsent(key, k -> new long[2]);
                    acc[0] += ra.getTotalCount();
                    acc[1] += (ra.getTotalCount() - ra.getAvailableCount());
                });

        List<OccupancyPeriodDto> periods = accumulator.entrySet().stream()
                .map(e -> {
                    long total = e.getValue()[0];
                    long booked = e.getValue()[1];
                    double rate = total == 0 ? 0.0 : (booked * 100.0) / total;
                    return new OccupancyPeriodDto(e.getKey(), total, booked, Math.round(rate * 100) / 100.0);
                })
                .toList();

        return new OccupancyReportResponse(hotel.getId(), hotel.getName(), groupBy.name(), from, to, periods);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public RevenueReportResponse revenueReport(Long hotelId, ReportGroupBy groupBy, LocalDate from, LocalDate to) {
        Hotel hotel = findReportHotel(hotelId, from, to);
        Instant start = from.atStartOfDay(REPORT_ZONE).toInstant();
        Instant end = to.plusDays(1).atStartOfDay(REPORT_ZONE).toInstant();

        Map<String, Amounts> byPeriod = new TreeMap<>();
        List<MoneyMovement> collections = paymentRepository.findCollections(
                hotelId, List.of(PaymentStatus.SUCCESS, PaymentStatus.REFUNDED), start, end);
        List<MoneyMovement> refunds = paymentRepository.findRefunds(hotelId, RefundStatus.SUCCEEDED, start, end);
        collections.forEach(movement -> byPeriod.merge(periodKey(movement, groupBy),
                Amounts.of(movement.amount(), BigDecimal.ZERO), ReportService::addAmounts));
        refunds.forEach(movement -> byPeriod.merge(periodKey(movement, groupBy),
                Amounts.of(BigDecimal.ZERO, movement.amount()), ReportService::addAmounts));
        List<Period> periods = byPeriod.entrySet().stream()
                .map(entry -> new Period(entry.getKey(), entry.getValue()))
                .toList();
        Amounts totals = byPeriod.values().stream()
                .reduce(Amounts.of(BigDecimal.ZERO, BigDecimal.ZERO), ReportService::addAmounts);
        return new RevenueReportResponse(hotel.getId(), hotel.getName(), groupBy.name(), from, to, totals, periods);
    }

    private Hotel findReportHotel(Long hotelId, LocalDate from, LocalDate to) {
        if (to.isBefore(from)) {
            throw new InvalidDateRangeException("Ngày kết thúc phải từ ngày bắt đầu trở đi.");
        }
        return hotelRepository.findById(hotelId)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", hotelId));
    }

    private String periodKey(MoneyMovement movement, ReportGroupBy groupBy) {
        return periodKey(movement.occurredAt().atZone(REPORT_ZONE).toLocalDate(), groupBy);
    }

    private static Amounts addAmounts(Amounts first, Amounts second) {
        return Amounts.of(first.collected().add(second.collected()), first.refunded().add(second.refunded()));
    }

    private String periodKey(LocalDate date, ReportGroupBy groupBy) {
        return switch (groupBy) {
            case MONTH -> String.format("%04d-%02d", date.getYear(), date.getMonthValue());
            case QUARTER -> String.format("%04d-Q%d", date.getYear(), ((date.getMonthValue() - 1) / 3) + 1);
            case YEAR -> String.valueOf(date.getYear());
        };
    }
}
