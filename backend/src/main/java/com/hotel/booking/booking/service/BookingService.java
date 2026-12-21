package com.hotel.booking.booking.service;

import com.hotel.booking.availability.service.AvailabilityService;
import com.hotel.booking.booking.dto.CancellationQuote;
import com.hotel.booking.booking.dto.ChangeBookingDatesRequest;
import com.hotel.booking.booking.dto.HoldBookingRequest;
import com.hotel.booking.booking.entity.Booking;
import com.hotel.booking.booking.entity.BookingStatus;
import com.hotel.booking.booking.repository.BookingRepository;
import com.hotel.booking.common.exception.BadRequestException;
import com.hotel.booking.common.exception.ConflictException;
import com.hotel.booking.common.exception.DuplicateHoldRequestException;
import com.hotel.booking.common.exception.ForbiddenBookingAccessException;
import com.hotel.booking.common.exception.InvalidBookingStateException;
import com.hotel.booking.common.exception.InvalidDateRangeException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.config.BookingProperties;
import com.hotel.booking.inventory.entity.Room;
import com.hotel.booking.inventory.entity.RoomStatus;
import com.hotel.booking.inventory.entity.RoomType;
import com.hotel.booking.inventory.repository.RoomRepository;
import com.hotel.booking.inventory.repository.RoomTypeRepository;
import com.hotel.booking.notification.event.BookingConfirmedEvent;
import com.hotel.booking.payment.entity.PaymentStatus;
import com.hotel.booking.payment.repository.PaymentRepository;
import com.hotel.booking.user.entity.RoleName;
import com.hotel.booking.user.entity.User;
import com.hotel.booking.user.repository.UserRepository;
import io.micrometer.core.annotation.Timed;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Dieu phoi luong dat phong theo dung 2 lop chong Race Condition o muc 2.4 &
 * muc 7.1 tai lieu thiet ke:
 *
 *   1) RoomLockService (Redis, soft-lock 10 phut)  -> chan double-submit cua CHINH user do
 *   2) AvailabilityService.reserve() (Postgres, Pessimistic Lock FOR UPDATE)
 *        -> nguon su that duy nhat quyet dinh ai thanh cong khi tranh chap phong cuoi cung
 *
 * Kho duoc TRU NGAY tai buoc hold() (khong doi den confirm()) de dam bao
 * trong luc khach dien thong tin thanh toan, khong ai khac co the "cuop"
 * mat phong do. Neu het han 10 phut ma chua thanh toan, kho duoc hoan lai
 * boi BookingExpirationScheduler.
 */
@Service
@Slf4j
public class BookingService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final DateTimeFormatter CODE_DATE_FORMAT = DateTimeFormatter.ofPattern("yyyyMMdd");

    private static final ZoneId HOTEL_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final BookingRepository bookingRepository;
    private final PaymentRepository paymentRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final RoomRepository roomRepository;
    private final UserRepository userRepository;
    private final AvailabilityService availabilityService;
    private final RoomLockService roomLockService;
    private final BookingProperties bookingProperties;
    private final ApplicationEventPublisher eventPublisher;
    private final Counter holdSuccessCounter;
    private final Counter holdOutOfStockCounter;

    public BookingService(BookingRepository bookingRepository, RoomTypeRepository roomTypeRepository,
                          RoomRepository roomRepository,
                          UserRepository userRepository, AvailabilityService availabilityService,
                          RoomLockService roomLockService, BookingProperties bookingProperties,
                          ApplicationEventPublisher eventPublisher, MeterRegistry meterRegistry,
                          PaymentRepository paymentRepository) {
        this.paymentRepository = paymentRepository;
        this.bookingRepository = bookingRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.roomRepository = roomRepository;
        this.userRepository = userRepository;
        this.availabilityService = availabilityService;
        this.roomLockService = roomLockService;
        this.bookingProperties = bookingProperties;
        this.eventPublisher = eventPublisher;
        // Metrics theo doi ty le thanh cong/het phong cua buoc Hold - muc 10 tai lieu thiet ke.
        // Xem tai /actuator/metrics/booking.hold.success (hoac .outofstock), hoac qua Prometheus.
        this.holdSuccessCounter = meterRegistry.counter("booking.hold.success");
        this.holdOutOfStockCounter = meterRegistry.counter("booking.hold.outofstock");
    }

    @Timed(value = "booking.hold.duration", description = "Thoi gian xu ly 1 request Hold booking")
    @Transactional
    public Booking hold(Long userId, HoldBookingRequest request) {
        if (!request.getCheckOut().isAfter(request.getCheckIn())) {
            throw new InvalidDateRangeException("checkOut phai sau checkIn");
        }

        RoomType roomType = roomTypeRepository.findById(request.getRoomTypeId())
                .orElseThrow(() -> new ResourceNotFoundException("RoomType", request.getRoomTypeId()));

        if (request.getGuestCount() > roomType.getMaxOccupancy()) {
            throw new InvalidBookingStateException(
                    "So khach vuot qua suc chua toi da (" + roomType.getMaxOccupancy() + ") cua loai phong nay");
        }

        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", userId));

        // Lop 1: Redis soft-lock - chan chinh user nay bam giu phong nhieu lan cho cung 1 slot
        boolean lockAcquired = roomLockService.tryAcquire(
                roomType.getId(), request.getCheckIn(), request.getCheckOut(), userId);
        if (!lockAcquired) {
            throw new DuplicateHoldRequestException();
        }

        try {
            // Lop 2 (TRONG TAM): tru kho that su bang Pessimistic Lock - day la buoc
            // duy nhat quyet dinh thanh/bai khi nhieu request tranh chap phong cuoi cung.
            availabilityService.reserve(roomType.getId(), request.getCheckIn(), request.getCheckOut(), 1);
        } catch (RuntimeException ex) {
            // Reserve that bai (het phong) -> nha lock Redis ngay, khong giu "cho" vo ich
            roomLockService.release(roomType.getId(), request.getCheckIn(), request.getCheckOut(), userId);
            holdOutOfStockCounter.increment();
            throw ex;
        }

        long nights = ChronoUnit.DAYS.between(request.getCheckIn(), request.getCheckOut());
        BigDecimal totalPrice = roomType.getBasePricePerNight().multiply(BigDecimal.valueOf(nights));

        Booking booking = Booking.builder()
                .code(generateUniqueCode())
                .user(user)
                .roomType(roomType)
                .checkIn(request.getCheckIn())
                .checkOut(request.getCheckOut())
                .guestCount(request.getGuestCount())
                .totalPrice(totalPrice)
                .status(BookingStatus.PENDING_PAYMENT)
                .holdExpiresAt(Instant.now().plusSeconds(bookingProperties.getHoldDurationMinutes() * 60))
                .build();

        Booking saved = bookingRepository.save(booking);
        holdSuccessCounter.increment();
        return saved;
    }

    /**
     * Xac nhan booking sau khi thanh toan thanh cong. O buoc nay CHUA tru
     * them kho (da tru tai hold()) - chi chuyen trang thai. Trong buoc tich
     * hop VNPay tiep theo, method nay se duoc PaymentService goi tu trong
     * xu ly IPN thay vi goi truc tiep tu Controller nhu hien tai.
     */
    @Transactional
    public Booking confirm(Long bookingId, Long userId) {
        Booking booking = lockOwnedBooking(bookingId, userId);

        if (booking.getStatus() != BookingStatus.PENDING_PAYMENT) {
            throw new InvalidBookingStateException("Booking khong o trang thai cho thanh toan");
        }
        if (booking.getHoldExpiresAt() != null && booking.getHoldExpiresAt().isBefore(Instant.now())) {
            throw new InvalidBookingStateException("Phien giu cho da het han, vui long dat lai");
        }

        return completeConfirmation(booking, userId);
    }

    /**
     * Xac nhan tu VNPay IPN: cho phep hoan tat neu booking van dang PENDING_PAYMENT
     * (kho van dang duoc giu cho den khi scheduler chuyen sang EXPIRED).
     */
    @Transactional
    public Booking confirmFromPayment(Long bookingId, Long userId) {
        Booking booking = lockOwnedBooking(bookingId, userId);
        if (booking.getStatus() != BookingStatus.PENDING_PAYMENT) {
            throw new InvalidBookingStateException("Booking khong o trang thai cho thanh toan");
        }
        return completeConfirmation(booking, userId);
    }

    private Booking completeConfirmation(Booking booking, Long userId) {
        booking.setStatus(BookingStatus.CONFIRMED);
        roomLockService.release(booking.getRoomType().getId(), booking.getCheckIn(), booking.getCheckOut(), userId);
        booking = bookingRepository.save(booking);

        // Phat event SAU khi da save - listener dung @TransactionalEventListener(AFTER_COMMIT)
        // nen chi thuc su chay khi transaction nay commit thanh cong (muc 13.4 tai lieu thiet ke).
        eventPublisher.publishEvent(new BookingConfirmedEvent(booking.getId()));
        return booking;
    }

    @Transactional
    public Booking cancel(Long bookingId, Long currentUserId, boolean isStaffOrAdmin) {
        return cancel(bookingId, currentUserId, isStaffOrAdmin, null);
    }

    @Transactional
    public Booking cancel(Long bookingId, Long currentUserId, boolean isStaffOrAdmin, BigDecimal expectedFee) {
        Booking booking = bookingRepository.findLockedById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking", bookingId));

        if (!isStaffOrAdmin && !booking.getUser().getId().equals(currentUserId)) {
            throw new ForbiddenBookingAccessException();
        }
        var quote = quoteCancellation(booking, Instant.now());
        if (expectedFee != null && expectedFee.compareTo(quote.fee()) != 0) {
            throw new ConflictException("Phí hủy đã thay đổi. Vui lòng kiểm tra lại.");
        }
        availabilityService.release(
                booking.getRoomType().getId(), booking.getCheckIn(), booking.getCheckOut(), 1);
        if (booking.getStatus() == BookingStatus.PENDING_PAYMENT) {
            roomLockService.release(
                    booking.getRoomType().getId(), booking.getCheckIn(), booking.getCheckOut(), booking.getUser().getId());
        }

        booking.setCancellationFee(quote.fee());
        booking.setStatus(BookingStatus.CANCELLED);
        Booking saved = bookingRepository.save(booking);
        eventPublisher.publishEvent(new com.hotel.booking.payment.event.BookingCancelledEvent(saved.getId(), quote.fee()));
        return saved;
    }

    @Transactional(readOnly = true)
    public List<Booking> myBookings(Long userId) {
        return bookingRepository.findByUserIdOrderByCreateAtDesc(userId);
    }

    @Transactional(readOnly = true)
    public Booking getById(Long bookingId, Long currentUserId, boolean isStaffOrAdmin) {
        Booking booking = bookingRepository.findById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking", bookingId));
        if (!isStaffOrAdmin && !booking.getUser().getId().equals(currentUserId)) {
            throw new ForbiddenBookingAccessException();
        }
        return booking;
    }

    /**
     * Staff xac nhan khach nhan phong - chuyen tu CONFIRMED sang CHECKED_IN,
     * dong thoi gan 1 phong vat ly dang AVAILABLE va chuyen trang thai sang OCCUPIED.
     */
    @Transactional
    public Booking checkIn(Long bookingId) {
        Booking booking = bookingRepository.findLockedById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking", bookingId));
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new InvalidBookingStateException("Chi booking CONFIRMED moi duoc check-in");
        }
        Room room = roomRepository
                .findFirstByRoomTypeIdAndActiveTrueAndStatusOrderByRoomNumberAsc(
                        booking.getRoomType().getId(), RoomStatus.AVAILABLE)
                .orElseThrow(() -> new InvalidBookingStateException(
                        "Hiện không còn phòng vật lý trống cho hạng phòng này. Vui lòng kiểm tra mục Trạng thái phòng (Dọn phòng / Bảo trì)."));
        room.setStatus(RoomStatus.OCCUPIED);
        roomRepository.save(room);
        booking.setAssignedRoom(room);
        booking.setStatus(BookingStatus.CHECKED_IN);
        return bookingRepository.save(booking);
    }

    /**
     * Staff xac nhan khach tra phong - chuyen tu CHECKED_IN sang CHECKED_OUT,
     * dong thoi chuyen phong vat ly da gan tu OCCUPIED sang CLEANING (cho don phong).
     */
    @Transactional
    public Booking checkOut(Long bookingId) {
        Booking booking = bookingRepository.findLockedById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking", bookingId));
        if (booking.getStatus() != BookingStatus.CHECKED_IN) {
            throw new InvalidBookingStateException("Chi booking CHECKED_IN moi duoc check-out");
        }
        if (booking.getAssignedRoom() != null) {
            roomRepository.lockActiveById(booking.getAssignedRoom().getId()).ifPresent(room -> {
                if (room.getStatus() == RoomStatus.OCCUPIED) {
                    room.setStatus(RoomStatus.CLEANING);
                    roomRepository.save(room);
                }
            });
        }
        booking.setStatus(BookingStatus.CHECKED_OUT);
        return bookingRepository.save(booking);
    }

    /**
     * Staff tao booking walk-in tai quay - CONFIRMED ngay (khong can hold/payment online).
     * Kho availability van bi tru de dam bao nhat quan.
     */
    @Transactional
    public Booking walkIn(HoldBookingRequest request, Long staffUserId, Long guestUserId, String guestEmail) {
        if (!request.getCheckOut().isAfter(request.getCheckIn())) {
            throw new InvalidDateRangeException("checkOut phai sau checkIn");
        }

        RoomType roomType = roomTypeRepository.findById(request.getRoomTypeId())
                .orElseThrow(() -> new ResourceNotFoundException("RoomType", request.getRoomTypeId()));

        if (request.getGuestCount() > roomType.getMaxOccupancy()) {
            throw new InvalidBookingStateException(
                    "So khach vuot qua suc chua toi da (" + roomType.getMaxOccupancy() + ") cua loai phong nay");
        }

        boolean hasEmail = guestEmail != null && !guestEmail.isBlank();
        if ((guestUserId != null) == hasEmail) {
            throw new BadRequestException("Nhập email hoặc ID tài khoản khách.");
        }
        var guestAccount = hasEmail
                ? userRepository.findByEmail(guestEmail.strip().toLowerCase(Locale.ROOT))
                : userRepository.findById(guestUserId);
        User guest = guestAccount.filter(account -> account.getRole().getName() == RoleName.ROLE_GUEST)
                .orElseThrow(() -> new BadRequestException("Không tìm thấy tài khoản khách phù hợp."));
        User staff = userRepository.findById(staffUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User (staff)", staffUserId));

        // Tru kho - giong nhu hold() nhung KHONG can Redis lock (vi staff lam truc tiep)
        availabilityService.reserve(roomType.getId(), request.getCheckIn(), request.getCheckOut(), 1);

        long nights = ChronoUnit.DAYS.between(request.getCheckIn(), request.getCheckOut());
        BigDecimal totalPrice = roomType.getBasePricePerNight().multiply(BigDecimal.valueOf(nights));

        Booking booking = Booking.builder()
                .code(generateUniqueCode())
                .user(guest)
                .roomType(roomType)
                .checkIn(request.getCheckIn())
                .checkOut(request.getCheckOut())
                .guestCount(request.getGuestCount())
                .totalPrice(totalPrice)
                .status(BookingStatus.CONFIRMED)
                .createdByStaff(staff)
                .build();

        Booking saved = bookingRepository.save(booking);
        eventPublisher.publishEvent(new BookingConfirmedEvent(saved.getId()));
        return saved;
    }

    @Transactional(readOnly = true)
    public CancellationQuote cancellationQuote(Long bookingId, Long userId, boolean isStaffOrAdmin) {
        return quoteCancellation(getById(bookingId, userId, isStaffOrAdmin), Instant.now());
    }

    private CancellationQuote quoteCancellation(Booking booking, Instant now) {
        if (booking.getStatus() == BookingStatus.PENDING_PAYMENT) {
            Instant expiresAt = booking.getHoldExpiresAt();
            if (expiresAt == null || !now.isBefore(expiresAt)) {
                throw new InvalidBookingStateException("Phiên giữ phòng đã hết hạn.");
            }
            return new CancellationQuote(BigDecimal.ZERO, expiresAt, expiresAt);
        }
        if (booking.getStatus() != BookingStatus.CONFIRMED) {
            throw new InvalidBookingStateException("Trạng thái hiện tại không cho phép hủy đặt phòng.");
        }
        Instant cancelUntil = checkInAt(booking.getCheckIn());
        if (!now.isBefore(cancelUntil)) {
            throw new InvalidBookingStateException("Đã qua hạn hủy đặt phòng.");
        }
        Instant freeUntil = cancelUntil.minus(Duration.ofHours(bookingProperties.getFreeCancellationHours()));
        BigDecimal fee = now.isAfter(freeUntil)
                ? booking.getTotalPrice().multiply(BigDecimal.valueOf(bookingProperties.getLateCancellationPercent()))
                        .movePointLeft(2).setScale(0, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;
        return new CancellationQuote(fee, freeUntil, cancelUntil);
    }

    @Transactional
    public Booking changeDates(Long bookingId, Long userId, boolean isStaffOrAdmin, ChangeBookingDatesRequest request) {
        Booking booking = bookingRepository.findLockedById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking", bookingId));
        if (!isStaffOrAdmin && !booking.getUser().getId().equals(userId)) {
            throw new ForbiddenBookingAccessException();
        }

        Instant now = Instant.now();
        boolean pending = booking.getStatus() == BookingStatus.PENDING_PAYMENT;
        var policy = quoteCancellation(booking, now);
        if (!pending && now.isAfter(policy.freeUntil())) {
            throw new InvalidBookingStateException("Đã qua hạn đổi ngày đặt phòng.");
        }
        if (!request.checkOut().isAfter(request.checkIn()) || !now.isBefore(checkInAt(request.checkIn()))) {
            throw new InvalidDateRangeException("Ngày nhận và trả phòng mới không hợp lệ.");
        }

        LocalDate oldIn = booking.getCheckIn();
        LocalDate oldOut = booking.getCheckOut();
        if (oldIn.equals(request.checkIn()) && oldOut.equals(request.checkOut())) {
            return booking;
        }
        long nights = ChronoUnit.DAYS.between(request.checkIn(), request.checkOut());
        if (!pending && nights != ChronoUnit.DAYS.between(oldIn, oldOut)) {
            throw new InvalidBookingStateException("Đơn đã xác nhận phải giữ nguyên số đêm khi đổi ngày.");
        }
        if (pending && paymentRepository.existsByBookingIdAndStatusIn(bookingId,
                List.of(PaymentStatus.PENDING, PaymentStatus.SUCCESS))) {
            throw new InvalidBookingStateException("Không thể đổi ngày khi đơn đã tạo giao dịch thanh toán.");
        }

        Long roomTypeId = booking.getRoomType().getId();
        availabilityService.moveReservation(roomTypeId, oldIn, oldOut, request.checkIn(), request.checkOut());
        if (pending) {
            Duration remaining = Duration.between(Instant.now(), policy.cancelUntil());
            if (remaining.toMillis() <= 0) {
                throw new InvalidBookingStateException("Phiên giữ phòng đã hết hạn.");
            }
            movePendingHold(booking.getUser().getId(), roomTypeId, oldIn, oldOut, request, remaining);
            booking.setTotalPrice(booking.getRoomType().getBasePricePerNight().multiply(BigDecimal.valueOf(nights)));
        }
        booking.setCheckIn(request.checkIn());
        booking.setCheckOut(request.checkOut());
        return booking;
    }

    private void movePendingHold(Long ownerId, Long roomTypeId, LocalDate oldIn, LocalDate oldOut,
                                 ChangeBookingDatesRequest request, Duration remaining) {
        if (!roomLockService.tryAcquire(roomTypeId, request.checkIn(), request.checkOut(), ownerId, remaining)) {
            throw new DuplicateHoldRequestException();
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                try {
                    if (status == STATUS_COMMITTED) {
                        roomLockService.release(roomTypeId, oldIn, oldOut, ownerId);
                    } else {
                        roomLockService.release(roomTypeId, request.checkIn(), request.checkOut(), ownerId);
                    }
                } catch (RuntimeException ex) {
                    log.warn("Could not release booking hold lock after date change", ex);
                }
            }
        });
    }

    private Instant checkInAt(LocalDate date) {
        return date.atTime(bookingProperties.getCheckInTime()).atZone(HOTEL_ZONE).toInstant();
    }

    @Transactional
    public Booking lockOwnedBooking(Long bookingId, Long userId) {
        Booking booking = bookingRepository.findLockedById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking", bookingId));
        if (!booking.getUser().getId().equals(userId)) {
            throw new ForbiddenBookingAccessException();
        }
        return booking;
    }

    private String generateUniqueCode() {
        String code;
        do {
            code = "BK" + CODE_DATE_FORMAT.format(java.time.LocalDate.now())
                    + String.format("%04d", RANDOM.nextInt(10_000));
        } while (bookingRepository.existsByCode(code));
        return code;
    }
}
