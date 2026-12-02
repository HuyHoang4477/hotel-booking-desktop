package com.hotel.booking.availability.service;

import com.hotel.booking.availability.entity.RoomAvailability;
import com.hotel.booking.availability.repository.RoomAvailabilityRepository;
import com.hotel.booking.common.exception.BadRequestException;
import com.hotel.booking.common.exception.ConflictException;
import com.hotel.booking.common.exception.InvalidDateRangeException;
import com.hotel.booking.common.exception.OutOfStockException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.config.AvailabilityProperties;
import com.hotel.booking.inventory.entity.Amenity;
import com.hotel.booking.inventory.entity.RoomType;
import com.hotel.booking.inventory.repository.HotelRepository;
import com.hotel.booking.inventory.repository.RoomRepository;
import com.hotel.booking.inventory.repository.RoomTypeRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Trung tam cua Phan he Ma tran Phong trong (muc 2.2) va la noi hien thuc
 * hoa lop khoa du lieu chong Race Condition (muc 2.4 - lop Pessimistic Lock
 * o DB, dung cho luc confirm booking that su, khac voi Redis soft-lock 10
 * phut se lam o buoc Booking & Locking).
 */
@Service
public class AvailabilityService {

    private final RoomAvailabilityRepository availabilityRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final RoomRepository roomRepository;
    private final AvailabilityProperties availabilityProperties;

    private final HotelRepository hotelRepository;

    public AvailabilityService(RoomAvailabilityRepository availabilityRepository,
                               RoomTypeRepository roomTypeRepository,
                               RoomRepository roomRepository,
                               AvailabilityProperties availabilityProperties, HotelRepository hotelRepository) {
        this.availabilityRepository = availabilityRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.roomRepository = roomRepository;
        this.availabilityProperties = availabilityProperties;
        this.hotelRepository = hotelRepository;
    }

    /**
     * Dong bo lai so luong phong (total_count) cho 1 RoomType trong toan bo
     * "horizon" (vd 365 ngay ke tu hom nay), dua tren so dong Room hien co
     * trong bang `room`. Goi ham nay moi khi Admin them/xoa mot Room.
     *
     * - Ngay chua co du lieu -> tao moi voi total=available=soLuongPhongHienTai
     * - Ngay da co du lieu -> dieu chinh total theo delta, available cong/tru
     *   theo dung delta do (khong dam den phan da bi dat/giu cho)
     */
    @Transactional
    public void syncCapacityForRoomType(Long roomTypeId) {
        RoomType roomType = roomTypeRepository.lockActiveById(roomTypeId).orElse(null);
        if (roomType == null) {
            return;
        }

        long currentRoomCount = roomRepository.countByRoomTypeIdAndActiveTrue(roomTypeId);
        LocalDate from = today();
        LocalDate to = from.plusDays(availabilityProperties.getInitHorizonDays());

        List<RoomAvailability> existing =
                availabilityRepository.lockForUpdate(roomTypeId, from, to);

        var existingByDate = existing.stream()
                .collect(Collectors.toMap(RoomAvailability::getDate, ra -> ra));

        List<RoomAvailability> toSave = new ArrayList<>();
        for (LocalDate date = from; date.isBefore(to); date = date.plusDays(1)) {
            RoomAvailability ra = existingByDate.get(date);
            if (ra == null) {
                toSave.add(RoomAvailability.builder()
                        .roomType(roomType)
                        .date(date)
                        .totalCount((int) currentRoomCount)
                        .availableCount((int) currentRoomCount)
                        .build());
            } else {
                int delta = (int) currentRoomCount - ra.getTotalCount();
                if (delta != 0) {
                    int newAvailable = ra.getAvailableCount() + delta;
                    if (newAvailable < 0) {
                        throw new ConflictException("Không thể giảm số phòng vì còn đặt phòng ngày " + date + ".");
                    }
                    ra.setTotalCount((int) currentRoomCount);
                    ra.setAvailableCount(newAvailable);
                    toSave.add(ra);
                }
            }
        }
        availabilityRepository.saveAll(toSave);
    }

    /**
     * Tim cac RoomType con du phong trong toan bo khoang [checkIn, checkOut).
     * KHONG khoa du lieu (read-only) - chi phuc vu hien thi ket qua tim kiem,
     * so luong co the thay doi giua luc search va luc guest bam "Giu phong".
     */
    @Transactional(readOnly = true)
    public List<RoomTypeAvailabilityResult> search(Long hotelId, LocalDate checkIn, LocalDate checkOut,
                                                   int guests, int roomsRequested) {
        return search(hotelId, checkIn, checkOut, guests, roomsRequested, null, null, Set.of());
    }

    @Transactional(readOnly = true)
    public List<RoomTypeAvailabilityResult> search(Long hotelId, LocalDate checkIn, LocalDate checkOut,
                                                   int guests, int roomsRequested, BigDecimal minPrice,
                                                   BigDecimal maxPrice, Set<Long> amenityIds) {
        validateDateRange(checkIn, checkOut);
        if ((minPrice != null && minPrice.signum() < 0) || (maxPrice != null && maxPrice.signum() < 0)
                || (minPrice != null && maxPrice != null && minPrice.compareTo(maxPrice) > 0)) {
            throw new BadRequestException("Khoảng giá không hợp lệ.");
        }

        if (checkOut.isAfter(horizonEnd())) {
            return List.of();
        }

        List<RoomType> candidates = hotelId != null
                ? roomTypeRepository.findByHotelId(hotelId)
                : roomTypeRepository.findAll();

        return candidates.stream()
                .filter(rt -> rt.isActive() && Boolean.TRUE.equals(rt.getHotel().getActive()))
                .filter(rt -> rt.getMaxOccupancy() >= guests)
                .filter(rt -> minPrice == null || rt.getBasePricePerNight().compareTo(minPrice) >= 0)
                .filter(rt -> maxPrice == null || rt.getBasePricePerNight().compareTo(maxPrice) <= 0)
                .filter(rt -> amenityIds.isEmpty() || rt.getAmenities().stream()
                        .map(Amenity::getId).collect(Collectors.toSet())
                        .containsAll(amenityIds))
                .map(rt -> evaluate(rt, checkIn, checkOut, roomsRequested))
                .filter(Objects::nonNull)
                .toList();
    }

    private RoomTypeAvailabilityResult evaluate(RoomType roomType, LocalDate checkIn, LocalDate checkOut,
                                                int roomsRequested) {
        long expectedDays = ChronoUnit.DAYS.between(checkIn, checkOut);
        List<RoomAvailability> rows = availabilityRepository
                .findByRoomTypeIdAndDateBetweenOrderByDate(roomType.getId(), checkIn, checkOut.minusDays(1));

        // Thieu du lieu (chua duoc sync/khoi tao het horizon) -> coi nhu khong the ban de an toan
        if (rows.size() != expectedDays) {
            return null;
        }

        int minAvailable = rows.stream().mapToInt(RoomAvailability::getAvailableCount).min().orElse(0);
        if (minAvailable < roomsRequested) {
            return null;
        }

        BigDecimal pricePerNight = roomType.getBasePricePerNight() != null
                ? roomType.getBasePricePerNight()
                : BigDecimal.ZERO;
        BigDecimal totalPrice = pricePerNight.multiply(BigDecimal.valueOf(expectedDays));

        return new RoomTypeAvailabilityResult(
                roomType.getHotel().getId(),
                roomType.getHotel().getName(),
                roomType.getId(),
                roomType.getName(),
                roomType.getStandardOccupancy(),
                roomType.getMaxOccupancy(),
                minAvailable,
                (int) expectedDays,
                pricePerNight,
                totalPrice,
                roomType.getImageUrl());
    }

    /**
     * Tru kho THAT SU (dung khi confirm booking, sau khi thanh toan thanh
     * cong - se noi voi BookingService o buoc sau). Dung Pessimistic Lock
     * (SELECT ... FOR UPDATE) de dam bao dung 1 request thanh cong khi
     * nhieu request cung tranh chap phong cuoi cung - day la phan demo
     * trong tam cua toan bo he thong (muc 2.4 / muc 9 tai lieu thiet ke).
     */
    @Transactional
    public void reserve(Long roomTypeId, LocalDate checkIn, LocalDate checkOut, int quantity) {
        validateDateRange(checkIn, checkOut);
        ensureWithinHorizon(roomTypeId, checkOut);
        lockBookable(roomTypeId);

        List<RoomAvailability> rows = availabilityRepository.lockForUpdate(roomTypeId, checkIn, checkOut);
        long expectedDays = ChronoUnit.DAYS.between(checkIn, checkOut);
        if (rows.size() != expectedDays) {
            throw new OutOfStockException(roomTypeId, checkIn);
        }

        for (RoomAvailability ra : rows) {
            if (ra.getAvailableCount() < quantity) {
                throw new OutOfStockException(roomTypeId, ra.getDate());
            }
        }
        for (RoomAvailability ra : rows) {
            ra.setAvailableCount(ra.getAvailableCount() - quantity);
        }
        availabilityRepository.saveAll(rows);
    }

    /**
     * Hoan lai kho khi booking bi huy hoac het han giu cho (Session Timeout).
     * Cung dung Pessimistic Lock de tranh cong don sai khi hoan kho dong thoi
     * voi 1 request reserve() khac dang chay.
     */
    @Transactional
    public void release(Long roomTypeId, LocalDate checkIn, LocalDate checkOut, int quantity) {
        List<RoomAvailability> rows = availabilityRepository.lockForUpdate(roomTypeId, checkIn, checkOut);
        for (RoomAvailability ra : rows) {
            int newAvailable = Math.min(ra.getTotalCount(), ra.getAvailableCount() + quantity);
            ra.setAvailableCount(newAvailable);
        }
        availabilityRepository.saveAll(rows);
    }

    private void lockBookable(Long roomTypeId) {
        RoomType roomType = roomTypeRepository.findById(roomTypeId)
                .orElseThrow(() -> new ResourceNotFoundException("RoomType", roomTypeId));
        Long hotelId = roomType.getHotel().getId();
        hotelRepository.lockActiveById(hotelId)
                .orElseThrow(() -> new ConflictException("Khách sạn đã ngừng nhận đặt phòng."));
        roomTypeRepository.lockBookableById(roomTypeId)
                .orElseThrow(() -> new ConflictException("Loại phòng đã ngừng nhận đặt phòng."));
    }

    @Transactional
    public void moveReservation(Long roomTypeId, LocalDate oldIn, LocalDate oldOut,
                                LocalDate newIn, LocalDate newOut) {
        validateDateRange(newIn, newOut);
        ensureWithinHorizon(roomTypeId, newOut);
        lockBookable(roomTypeId);
        // Lock the combined range in date order, including for two concurrent moves in opposite directions.
        LocalDate from = oldIn.isBefore(newIn) ? oldIn : newIn;
        LocalDate to = oldOut.isAfter(newOut) ? oldOut : newOut;
        var rows = availabilityRepository.lockForUpdate(roomTypeId, from, to);
        long newNights = 0;
        for (RoomAvailability row : rows) {
            LocalDate date = row.getDate();
            boolean inOld = !date.isBefore(oldIn) && date.isBefore(oldOut);
            boolean inNew = !date.isBefore(newIn) && date.isBefore(newOut);
            if (inNew) {
                newNights++;
            }
            if (inNew && !inOld) {
                if (row.getAvailableCount() == 0) {
                    throw new OutOfStockException(roomTypeId, date);
                }
                row.setAvailableCount(row.getAvailableCount() - 1);
            } else if (inOld && !inNew) {
                row.setAvailableCount(Math.min(row.getTotalCount(), row.getAvailableCount() + 1));
            }
        }
        if (newNights != ChronoUnit.DAYS.between(newIn, newOut)) {
            throw new OutOfStockException(roomTypeId, newIn);
        }
    }

    private void ensureWithinHorizon(Long roomTypeId, LocalDate checkOut) {
        LocalDate horizonEnd = horizonEnd();
        if (checkOut.isAfter(horizonEnd)) {
            throw new OutOfStockException(roomTypeId, horizonEnd);
        }
    }

    private LocalDate horizonEnd() {
        return today().plusDays(availabilityProperties.getInitHorizonDays());
    }

    public static LocalDate today() {
        return LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh"));
    }

    private void validateDateRange(LocalDate checkIn, LocalDate checkOut) {
        if (checkIn == null || checkOut == null) {
            throw new InvalidDateRangeException("checkIn/checkOut khong duoc de trong");
        }
        if (!checkOut.isAfter(checkIn)) {
            throw new InvalidDateRangeException("checkOut phai sau checkIn");
        }
        if (checkIn.isBefore(today())) {
            throw new InvalidDateRangeException("checkIn khong duoc o qua khu");
        }
    }

    public record RoomTypeAvailabilityResult(
            Long hotelId,
            String hotelName,
            Long roomTypeId,
            String roomTypeName,
            int standardOccupancy,
            int maxOccupancy,
            int minAvailableRooms,
            int nights,
            BigDecimal pricePerNight,
            BigDecimal totalPrice,
            String imageUrl) {
    }
}
