package com.hotel.booking.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.hotel.booking.notification.EmailService;
import com.hotel.booking.notification.NotificationService;
import com.hotel.booking.notification.entity.NotificationChannel;
import com.hotel.booking.notification.entity.NotificationStatus;
import com.hotel.booking.notification.repository.NotificationLogRepository;
import com.hotel.booking.payment.entity.RefundStatus;
import com.hotel.booking.payment.entity.PaymentStatus;
import com.hotel.booking.payment.repository.PaymentRepository;
import com.hotel.booking.payment.service.RefundService;
import com.hotel.booking.payment.service.VNPayGatewayService;
import com.hotel.booking.payment.service.VNPayRefundGateway;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HexFormat;
import java.util.TreeMap;
import java.util.stream.Collectors;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.hotel.booking.availability.repository.RoomAvailabilityRepository;
import com.hotel.booking.availability.service.AvailabilityHorizonScheduler;
import com.hotel.booking.availability.service.AvailabilityService;
import com.hotel.booking.security.JwtTokenProvider;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import com.hotel.booking.booking.dto.HoldBookingRequest;
import com.hotel.booking.booking.repository.BookingRepository;
import com.hotel.booking.booking.service.BookingService;
import com.hotel.booking.common.exception.OutOfStockException;
import com.hotel.booking.inventory.entity.Hotel;
import com.hotel.booking.inventory.entity.Room;
import com.hotel.booking.inventory.entity.RoomStatus;
import com.hotel.booking.inventory.entity.RoomType;
import com.hotel.booking.inventory.repository.HotelRepository;
import com.hotel.booking.inventory.repository.RoomRepository;
import com.hotel.booking.inventory.repository.RoomTypeRepository;
import com.hotel.booking.user.entity.Role;
import com.hotel.booking.user.entity.RoleName;
import com.hotel.booking.user.entity.User;
import com.hotel.booking.user.entity.UserStatus;
import com.hotel.booking.user.repository.RoleRepository;
import com.hotel.booking.user.repository.UserRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

/**
 * DEMO TRONG TAM cua toan bo he thong (muc 2.4 & muc 9 tai lieu thiet ke):
 * Ban 20 thread cung goi BookingService.hold() cho CUNG 1 RoomType/ngay chi
 * con dung 1 phong trong -> ky vong dung 1 thread thanh cong, 19 thread con
 * lai nhan OutOfStockException. Neu co >= 2 thread thanh cong nghia la co
 * Race Condition (loi thiet ke), test se FAIL.
 */
@Testcontainers
@AutoConfigureMockMvc
@SpringBootTest(properties = {
        "app.jwt.secret=integration-fixture-key-not-valid-for-deployment",
        "app.booking.free-cancellation-hours=48",
        "app.bootstrap.admin.email=",
        "app.bootstrap.admin.password=",
        "app.vnpay.tmn-code=DEMO2026",
        "app.vnpay.hash-secret=integration-test-provider-secret",
        "app.vnpay.app-url=",
        "app.vnpay.refund-scan-ms=600000",
        "app.notification.scan-ms=600000",
        "app.zalo.enabled=false"
})
class BookingRaceConditionIT {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>(DockerImageName.parse("postgres:16-alpine"))
            .withDatabaseName("hotel_booking_test")
            .withUsername("test")
            .withPassword("test");

    @Container
    static GenericContainer<?> redis = new GenericContainer<>(DockerImageName.parse("redis:7-alpine"))
            .withExposedPorts(6379);

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.data.redis.password", () -> "");
        registry.add("spring.data.redis.host", redis::getHost);
        registry.add("spring.data.redis.port", () -> redis.getMappedPort(6379));
    }

    @Autowired
    private BookingService bookingService;
    @Autowired
    private HotelRepository hotelRepository;
    @Autowired
    private RoomTypeRepository roomTypeRepository;
    @Autowired
    private RoomRepository roomRepository;
    @Autowired
    private RoleRepository roleRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private BookingRepository bookingRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @Autowired
    private com.hotel.booking.availability.service.AvailabilityService availabilityService;

    @MockitoBean private EmailService email;
    @MockitoBean private VNPayRefundGateway refundGateway;
    @Autowired private NotificationService notificationService;
    @Autowired private NotificationLogRepository notificationLogs;
    @Autowired private PaymentRepository payments;
    @Autowired private RefundService refunds;
    @Autowired private VNPayGatewayService signing;

    @Autowired private MockMvc http;
    @Autowired private ObjectMapper json;
    @Autowired private JwtTokenProvider tokens;
    @Autowired private AvailabilityHorizonScheduler horizon;
    @Autowired private RoomAvailabilityRepository stocks;

    private RoomType roomType;
    private LocalDate checkIn;
    private LocalDate checkOut;
    private static final int CONCURRENT_USERS = 20;

    @BeforeEach
    void setUp() {
        notificationLogs.deleteAllInBatch();
        // Each test creates its own room type in an isolated container database.
        // Keep Flyway seed data: deleting parent rows breaks its foreign keys.

        Hotel hotel = hotelRepository.save(Hotel.builder()
                .name("Test Hotel").address("123 Test St").phone("0900000000").active(true).build());

        roomType = roomTypeRepository.save(RoomType.builder()
                .hotel(hotel).name("Deluxe").description("Test room type")
                .standardOccupancy(2).maxOccupancy(4)
                .basePricePerNight(new BigDecimal("500000"))
                .build());

        // CHI 1 phong duy nhat -> diem tranh chap chinh cua test
        roomRepository.save(Room.builder()
                .roomType(roomType).roomNumber("101").floor(1).status(RoomStatus.AVAILABLE).build());

        checkIn = AvailabilityService.today().plusDays(10);
        checkOut = checkIn.plusDays(2);

        availabilityService.syncCapacityForRoomType(roomType.getId());
    }

    @Test
    void chiDungMotTrongNhieuRequestDongThoiDuocGiuPhongCuoiCung() throws InterruptedException {
        Role guestRole = roleRepository.findByName(RoleName.ROLE_GUEST).orElseThrow();

        List<User> users = new ArrayList<>();
        for (int i = 0; i < CONCURRENT_USERS; i++) {
            users.add(userRepository.save(User.builder()
                    .fullName("Guest " + i)
                    .email("guest" + i + "@test.local")
                    .passwordHash(passwordEncoder.encode("Password123"))
                    .status(UserStatus.ACTIVE)
                    .role(guestRole)
                    .build()));
        }

        ExecutorService pool = Executors.newFixedThreadPool(CONCURRENT_USERS);
        CountDownLatch readyLatch = new CountDownLatch(CONCURRENT_USERS);
        CountDownLatch startLatch = new CountDownLatch(1);
        CountDownLatch doneLatch = new CountDownLatch(CONCURRENT_USERS);

        AtomicInteger successCount = new AtomicInteger(0);
        AtomicInteger outOfStockCount = new AtomicInteger(0);

        for (User user : users) {
            pool.submit(() -> {
                try {
                    readyLatch.countDown();
                    startLatch.await(); // dam bao tat ca thread bam "Giu phong" gan nhu cung 1 luc

                    HoldBookingRequest request = new HoldBookingRequest();
                    request.setRoomTypeId(roomType.getId());
                    request.setCheckIn(checkIn);
                    request.setCheckOut(checkOut);
                    request.setGuestCount(2);

                    bookingService.hold(user.getId(), request);
                    successCount.incrementAndGet();
                } catch (OutOfStockException ex) {
                    outOfStockCount.incrementAndGet();
                } catch (Exception ex) {
                    // Loi khac (khong mong doi) - de lo ra ngoai qua log de de debug
                    ex.printStackTrace();
                } finally {
                    doneLatch.countDown();
                }
            });
        }

        readyLatch.await(10, TimeUnit.SECONDS);
        startLatch.countDown(); // "no sung" cho ca 20 thread cung chay
        boolean finished = doneLatch.await(30, TimeUnit.SECONDS);
        pool.shutdown();

        assertThat(finished).as("Tat ca thread phai hoan thanh trong 30s").isTrue();
        assertThat(successCount.get())
                .as("Dung 1 trong %d request dong thoi duoc thanh cong voi phong cuoi cung", CONCURRENT_USERS)
                .isEqualTo(1);
        assertThat(outOfStockCount.get()).isEqualTo(CONCURRENT_USERS - 1);
    }

    @Test
    void searchHoldChangeDatesAndCancelThroughHttp() throws Exception {
        String guest = bearer(createUser("dates", RoleName.ROLE_GUEST));
        Long hotelId = roomType.getHotel().getId();
        String admin = bearer(createUser("inventory", RoleName.ROLE_ADMIN));
        int amenityId = json.readTree(http.perform(get("/api/availability/amenities"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString())
                .get(0).path("id").asInt();

        http.perform(get("/api/availability/search")
                        .param("hotelId", hotelId.toString())
                        .param("checkIn", checkIn.toString())
                        .param("checkOut", checkOut.toString())
                        .param("guests", "3")
                        .param("minPrice", "500000")
                        .param("maxPrice", "500000"))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].roomTypeId").value(roomType.getId()));
        http.perform(get("/api/availability/search")
                        .param("hotelId", hotelId.toString())
                        .param("checkIn", checkIn.toString())
                        .param("checkOut", checkOut.toString())
                        .param("guests", "5"))
                .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
        http.perform(get("/api/availability/search")
                        .param("hotelId", hotelId.toString())
                        .param("checkIn", checkIn.toString())
                        .param("checkOut", checkOut.toString())
                        .param("amenityIds", Integer.toString(amenityId)))
                .andExpect(status().isOk()).andExpect(jsonPath("$").isEmpty());
        http.perform(put("/api/room-types/{id}", roomType.getId()).header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"name":"Deluxe","standardOccupancy":2,"maxOccupancy":4,
                                "basePricePerNight":500000,"amenityIds":[%d]}
                                """.formatted(amenityId)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.amenityIds[0]").value(amenityId));
        http.perform(get("/api/availability/search")
                        .param("hotelId", hotelId.toString())
                        .param("checkIn", checkIn.toString())
                        .param("checkOut", checkOut.toString())
                        .param("amenityIds", Integer.toString(amenityId)))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].roomTypeId").value(roomType.getId()));

        var hold = http.perform(post("/api/bookings/hold").header("Authorization", guest)
                        .contentType(MediaType.APPLICATION_JSON).content("""
                                {"roomTypeId":%d,"checkIn":"%s","checkOut":"%s","guestCount":2}
                                """.formatted(roomType.getId(), checkIn, checkOut)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PENDING_PAYMENT"))
                .andReturn();
        long id = json.readTree(hold.getResponse().getContentAsString()).path("id").asLong();

        http.perform(delete("/api/hotels/{id}", hotelId).header("Authorization", admin))
                .andExpect(status().isConflict());
        http.perform(delete("/api/room-types/{id}", roomType.getId()).header("Authorization", admin))
                .andExpect(status().isConflict());
        var room = roomRepository.findByRoomTypeIdAndActiveTrue(roomType.getId()).getFirst();
        http.perform(delete("/api/rooms/{id}", room.getId()).header("Authorization", admin))
                .andExpect(status().isConflict());

        http.perform(patch("/api/bookings/{id}/dates", id).header("Authorization", guest)
                        .contentType(MediaType.APPLICATION_JSON).content(dates(checkIn, checkOut.plusYears(2))))
                .andExpect(status().isConflict());
        assertAvailable(checkIn, 0);
        assertAvailable(checkOut, 1);

        User other = createUser("conflict", RoleName.ROLE_GUEST);
        HoldBookingRequest otherHold = new HoldBookingRequest();
        otherHold.setRoomTypeId(roomType.getId());
        otherHold.setCheckIn(checkOut);
        otherHold.setCheckOut(checkOut.plusDays(1));
        otherHold.setGuestCount(1);
        long blockerId = bookingService.hold(other.getId(), otherHold).getId();

        http.perform(patch("/api/bookings/{id}/dates", id).header("Authorization", guest)
                        .contentType(MediaType.APPLICATION_JSON).content(dates(checkIn.plusDays(1), checkOut.plusDays(1))))
                .andExpect(status().isConflict());
        assertAvailable(checkIn, 0);
        bookingService.cancel(blockerId, other.getId(), false);

        http.perform(patch("/api/bookings/{id}/dates", id).header("Authorization", guest)
                        .contentType(MediaType.APPLICATION_JSON).content(dates(checkIn.plusDays(1), checkOut.plusDays(1))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.checkIn").value(checkIn.plusDays(1).toString()));
        assertAvailable(checkIn, 1);
        assertAvailable(checkIn.plusDays(1), 0);
        assertAvailable(checkOut, 0);

        http.perform(get("/api/bookings/{id}/cancellation-quote", id).header("Authorization", guest))
                .andExpect(status().isOk()).andExpect(jsonPath("$.fee").value(0));
        http.perform(post("/api/bookings/{id}/cancel", id).header("Authorization", guest))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        assertAvailable(checkOut, 1);

        http.perform(delete("/api/rooms/{id}", room.getId()).header("Authorization", admin))
                .andExpect(status().isNoContent());
        assertAvailable(checkOut, 0);
        http.perform(delete("/api/room-types/{id}", roomType.getId()).header("Authorization", admin))
                .andExpect(status().isNoContent());
        assertThat(bookingRepository.findById(id)).isPresent();
    }

    @Test
    void confirmedBookingKeepsAmountWhenMovedAndRecordsLateCancellationFee() throws Exception {
        User user = createUser("late", RoleName.ROLE_GUEST);
        String guest = bearer(user);
        HoldBookingRequest request = new HoldBookingRequest();
        request.setRoomTypeId(roomType.getId());
        request.setCheckIn(checkIn);
        request.setCheckOut(checkOut);
        request.setGuestCount(2);
        long id = bookingService.hold(user.getId(), request).getId();
        bookingService.confirm(id, user.getId());

        LocalDate tomorrow = AvailabilityService.today().plusDays(1);
        http.perform(patch("/api/bookings/{id}/dates", id).header("Authorization", guest)
                        .contentType(MediaType.APPLICATION_JSON).content(dates(tomorrow, tomorrow.plusDays(2))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totalPrice").value(1_000_000));
        http.perform(get("/api/bookings/{id}/cancellation-quote", id).header("Authorization", guest))
                .andExpect(status().isOk()).andExpect(jsonPath("$.fee").value(200_000));
        http.perform(post("/api/bookings/{id}/cancel", id).header("Authorization", guest).param("expectedFee", "0"))
                .andExpect(status().isConflict());
        assertAvailable(tomorrow, 0);
        http.perform(post("/api/bookings/{id}/cancel", id).header("Authorization", guest).param("expectedFee", "200000"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.cancellationFee").value(200_000));
        assertAvailable(tomorrow, 1);
    }

    @Test
    void horizonRestoresMissingLastNightWithoutReplacingExistingRows() {
        LocalDate lastNight = AvailabilityService.today().plusDays(364);
        var existing = stocks.findByRoomTypeIdAndDate(roomType.getId(), checkIn).orElseThrow();
        stocks.delete(stocks.findByRoomTypeIdAndDate(roomType.getId(), lastNight).orElseThrow());

        horizon.extendHorizon();
        horizon.extendHorizon();

        assertAvailable(lastNight, 1);
        assertThat(stocks.findByRoomTypeIdAndDate(roomType.getId(), checkIn).orElseThrow().getId())
                .isEqualTo(existing.getId());
    }

    @Test
    void adminCanUploadAndRemoveHotelImage() throws Exception {
        String admin = bearer(createUser("images", RoleName.ROLE_ADMIN));
        long hotelId = roomType.getHotel().getId();
        var bytes = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(2, 2, java.awt.image.BufferedImage.TYPE_INT_RGB),
                "png", bytes);
        var upload = http.perform(multipart("/api/hotels/{id}/images", hotelId)
                        .file(new MockMultipartFile("file", "room.png", "image/png", bytes.toByteArray()))
                        .header("Authorization", admin))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.primary").value(true)).andReturn();
        long imageId = json.readTree(upload.getResponse().getContentAsString()).path("id").asLong();
        http.perform(get("/api/hotels/{id}/images/{imageId}", hotelId, imageId))
                .andExpect(status().isOk()).andExpect(content().contentType(MediaType.IMAGE_PNG));
        http.perform(delete("/api/hotels/{id}/images/{imageId}", hotelId, imageId).header("Authorization", admin))
                .andExpect(status().isNoContent());
        http.perform(get("/api/hotels/{id}/images/{imageId}", hotelId, imageId))
                .andExpect(status().isNotFound());
    }


    @Test
    void signedVnpayIpnConfirmsOnceQueuesEmailsAndRefundsAfterLateCancellation() throws Exception {
        User user = createUser("paid-cancel", RoleName.ROLE_GUEST);
        String guest = bearer(user);
        var booking = holdFor(user, AvailabilityService.today().plusDays(1));
        var payment = checkout(guest, booking.getId());
        assertThat(checkout(guest, booking.getId()).path("paymentId").asLong())
                .isEqualTo(payment.path("paymentId").asLong());
        var checkoutUrl = java.net.URI.create(payment.path("paymentUrl").asText());
        assertThat(checkoutUrl.getRawQuery()).contains("vnp_ExpireDate=" + signing.formatDate(booking.getHoldExpiresAt()));
        String reference = payment.path("transactionRef").asText();

        http.perform(get("/api/payments/vnpay/return").param("vnp_ResponseCode", "00"))
                .andExpect(status().isBadRequest());
        http.perform(vnpCallback("return", reference, "100000000", "00"))
                .andExpect(status().isOk()).andExpect(content().string(org.hamcrest.Matchers.containsString("Đang chờ")));
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus().name()).isEqualTo("PENDING_PAYMENT");
        http.perform(vnpCallback("ipn", reference, "10", "00"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.RspCode").value("04"));
        http.perform(vnpCallback("ipn", reference, "100000000", "00"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.RspCode").value("00"));
        http.perform(vnpCallback("ipn", reference, "100000000", "00"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.RspCode").value("02"));
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus().name()).isEqualTo("CONFIRMED");
        assertThat(notificationLogs.findAll()).hasSize(2);

        notificationService.processDue();
        assertThat(notificationLogs.findAll()).allMatch(log -> log.getStatus() == NotificationStatus.SENT);
        verify(email).sendBookingConfirmationEmail(eq(user.getEmail()), anyString(), eq(booking.getCode()),
                anyString(), anyString(), any(), any());
        verify(email).sendPaymentSuccessEmail(eq(user.getEmail()), anyString(), eq(booking.getCode()), any());

        http.perform(post("/api/bookings/{id}/cancel", booking.getId()).header("Authorization", guest))
                .andExpect(status().isOk()).andExpect(jsonPath("$.cancellationFee").value(200000));
        long id = payment.path("paymentId").asLong();
        assertThat(payments.findById(id).orElseThrow().getRefundAmount()).isEqualByComparingTo("800000");
        when(refundGateway.refund(argThat(p -> p.getId() == id))).thenReturn("70001");
        refunds.processPending();
        refunds.processPending();
        verify(refundGateway, times(1)).refund(any());
        http.perform(get("/api/payments/bookings/{id}", booking.getId()).header("Authorization", guest))
                .andExpect(status().isOk()).andExpect(jsonPath("$[0].refundStatus").value("SUCCEEDED"))
                .andExpect(jsonPath("$[0].refundAmount").value(800000));
    }

    @Test
    void lateIpnQueuesFullRefundAndLostResponseRequiresReconciliation() throws Exception {
        User user = createUser("late-ipn", RoleName.ROLE_GUEST);
        var booking = holdFor(user, checkIn);
        var payment = checkout(bearer(user), booking.getId());
        bookingService.cancel(booking.getId(), user.getId(), false);

        String reference = payment.path("transactionRef").asText();
        http.perform(vnpCallback("ipn", reference, "100000000", "00"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.RspCode").value("00"));
        long id = payment.path("paymentId").asLong();
        assertThat(bookingRepository.findById(booking.getId()).orElseThrow().getStatus().name()).isEqualTo("CANCELLED");
        assertThat(notificationLogs.findAll()).isEmpty();
        assertAvailable(checkIn, 1);

        when(refundGateway.refund(any())).thenThrow(new IllegalStateException("simulated timeout"));
        refunds.processPending();
        refunds.processPending();
        verify(refundGateway, times(1)).refund(any());
        assertThat(payments.findById(id).orElseThrow().getRefundStatus()).isEqualTo(RefundStatus.REVIEW);

        String admin = bearer(createUser("reconcile", RoleName.ROLE_ADMIN));
        http.perform(put("/api/admin/payments/{id}/refund-reconciliation", id)
                        .header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"amount":1000000,"reference":"70002"}
                                """))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("REFUNDED"));
    }

    @Test
    void staffCanBookAtFrontDeskByGuestEmailAndSendConfirmation() throws Exception {
        User guest = createUser("walk-in-guest", RoleName.ROLE_GUEST);
        User staff = createUser("walk-in-staff", RoleName.ROLE_STAFF);
        staff.setAssignedHotel(roomType.getHotel());
        userRepository.save(staff);
        String assigned = bearer(staff);
        String unassigned = bearer(createUser("walk-in-unassigned", RoleName.ROLE_STAFF));
        var request = json.createObjectNode()
                .put("roomTypeId", roomType.getId()).put("guestCount", 2)
                .put("checkIn", checkIn.toString()).put("checkOut", checkOut.toString());
        request.put("guestEmail", guest.getEmail().toUpperCase(java.util.Locale.ROOT));
        http.perform(post("/api/bookings/walk-in").header("Authorization", unassigned)
                        .contentType(MediaType.APPLICATION_JSON).content(request.toString()))
                .andExpect(status().isForbidden());
        request.put("guestEmail", staff.getEmail());
        http.perform(post("/api/bookings/walk-in").header("Authorization", assigned)
                        .contentType(MediaType.APPLICATION_JSON).content(request.toString()))
                .andExpect(status().isBadRequest());
        assertAvailable(checkIn, 1);
        assertThat(notificationLogs.findAll()).isEmpty();

        request.put("guestEmail", guest.getEmail().toUpperCase(java.util.Locale.ROOT));
        var response = http.perform(post("/api/bookings/walk-in").header("Authorization", assigned)
                        .contentType(MediaType.APPLICATION_JSON).content(request.toString()))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("CONFIRMED"))
                .andReturn().getResponse();
        var booking = json.readTree(response.getContentAsString());
        long bookingId = booking.path("id").asLong();
        assertAvailable(checkIn, 0);
        assertThat(notificationLogs.findAll()).singleElement()
                .satisfies(log -> assertThat(log.getStatus()).isEqualTo(NotificationStatus.PENDING));
        notificationService.processDue();
        verify(email).sendBookingConfirmationEmail(eq(guest.getEmail()), anyString(),
                eq(booking.path("code").asText()), anyString(), anyString(), eq(checkIn), eq(checkOut));

        http.perform(post("/api/bookings/{id}/check-in", bookingId).header("Authorization", assigned))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CHECKED_IN"));
        http.perform(post("/api/bookings/{id}/check-out", bookingId).header("Authorization", assigned))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CHECKED_OUT"));

        request.remove("guestEmail");
        request.put("guestUserId", guest.getId()).put("checkIn", checkOut.toString())
                .put("checkOut", checkOut.plusDays(1).toString());
        http.perform(post("/api/bookings/walk-in").header("Authorization", assigned)
                        .contentType(MediaType.APPLICATION_JSON).content(request.toString()))
                .andExpect(status().isCreated());
    }

    @Test
    void adminRevenueUsesVietnamPaymentAndRefundDatesAndScopesByHotel() throws Exception {
        User user = createUser("revenue-guest", RoleName.ROLE_GUEST);
        String guest = bearer(user);
        String staff = bearer(createUser("revenue-staff", RoleName.ROLE_STAFF));
        String admin = bearer(createUser("revenue-admin", RoleName.ROLE_ADMIN));
        var booking = holdFor(user, checkIn);
        long paymentId = checkout(guest, booking.getId()).path("paymentId").asLong();
        var payment = payments.findById(paymentId).orElseThrow();
        payment.setPaidAt(Instant.parse("2026-03-31T16:59:59Z"));
        payments.save(payment);

        String hotelId = roomType.getHotel().getId().toString();
        var report = get("/api/reports/revenue").param("hotelId", hotelId)
                .param("from", "2026-03-31").param("to", "2026-04-01").param("groupBy", "QUARTER");
        http.perform(report.header("Authorization", admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totals.collected").value(0))
                .andExpect(jsonPath("$.periods").isEmpty());

        payment.setStatus(PaymentStatus.REFUNDED);
        payment.setRefundStatus(RefundStatus.SUCCEEDED);
        payment.setRefundAmount(payment.getAmount());
        payment.setRefundedAt(Instant.parse("2026-03-31T17:00:00Z"));
        payments.save(payment);

        http.perform(report)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totals.collected").value(1000000))
                .andExpect(jsonPath("$.totals.refunded").value(1000000))
                .andExpect(jsonPath("$.totals.net").value(0))
                .andExpect(jsonPath("$.periods[0].periodLabel").value("2026-Q1"))
                .andExpect(jsonPath("$.periods[0].amounts.net").value(1000000))
                .andExpect(jsonPath("$.periods[1].periodLabel").value("2026-Q2"))
                .andExpect(jsonPath("$.periods[1].amounts.net").value(-1000000));

        var singleDay = "/api/reports/revenue?hotelId=%s&from=2026-04-01&to=2026-04-01".formatted(hotelId);
        http.perform(get(singleDay).header("Authorization", admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.totals.net").value(-1000000));
        http.perform(get(singleDay).header("Authorization", guest)).andExpect(status().isForbidden());
        http.perform(get(singleDay).header("Authorization", staff)).andExpect(status().isForbidden());

        Long otherHotelId = hotelRepository.findAll().stream().map(Hotel::getId)
                .filter(id -> !id.toString().equals(hotelId)).findFirst().orElseThrow();
        http.perform(get("/api/reports/revenue").header("Authorization", admin)
                        .param("hotelId", otherHotelId.toString()).param("from", "2026-03-31").param("to", "2026-04-01"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.periods").isEmpty());
    }

    @Test
    void emailRetriesAndDisabledZaloIsSkipped() throws Exception {
        User user = createUser("retry", RoleName.ROLE_GUEST);
        var booking = holdFor(user, checkIn);
        bookingService.confirm(booking.getId(), user.getId());
        doThrow(new jakarta.mail.MessagingException("simulated SMTP failure")).when(email)
                .sendBookingConfirmationEmail(anyString(), anyString(), anyString(), anyString(), anyString(), any(), any());

        for (int attempt = 1; attempt <= 3; attempt++) {
            notificationService.processDue();
            var attemptLog = notificationLogs.findAll().stream()
                    .filter(log -> log.getChannel() == NotificationChannel.EMAIL).findFirst().orElseThrow();
            assertThat(attemptLog.getAttempts()).isEqualTo(attempt);
            if (attempt < 3) {
                assertThat(attemptLog.getStatus()).isEqualTo(NotificationStatus.PENDING);
                assertThat(attemptLog.getNextAttemptAt()).isAfter(Instant.now());
                attemptLog.setNextAttemptAt(Instant.now().minusSeconds(1));
                notificationLogs.save(attemptLog);
            } else {
                assertThat(attemptLog.getStatus()).isEqualTo(NotificationStatus.FAILED);
            }
        }
        assertThat(notificationLogs.findAll()).anyMatch(log ->
                log.getChannel() == NotificationChannel.ZALO && log.getStatus() == NotificationStatus.SKIPPED);
        http.perform(get("/actuator/health/readiness"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.components.mail").doesNotExist());
    }

    private com.hotel.booking.booking.entity.Booking holdFor(User user, LocalDate date) {
        HoldBookingRequest request = new HoldBookingRequest();
        request.setRoomTypeId(roomType.getId());
        request.setCheckIn(date);
        request.setCheckOut(date.plusDays(2));
        request.setGuestCount(2);
        return bookingService.hold(user.getId(), request);
    }

    private com.fasterxml.jackson.databind.JsonNode checkout(String guest, Long bookingId) throws Exception {
        var response = http.perform(post("/api/payments/bookings/{id}/create", bookingId).header("Authorization", guest))
                .andExpect(status().isCreated()).andReturn().getResponse();
        return json.readTree(response.getContentAsString());
    }

    private MockHttpServletRequestBuilder vnpCallback(String endpoint, String reference, String amount, String state) throws Exception {
        var fields = new TreeMap<String, String>();
        fields.put("vnp_TmnCode", "DEMO2026");
        fields.put("vnp_TxnRef", reference);
        fields.put("vnp_Amount", amount);
        fields.put("vnp_ResponseCode", "00");
        fields.put("vnp_TransactionStatus", state);
        fields.put("vnp_TransactionNo", "230001");
        String payload = fields.entrySet().stream().map(entry -> entry.getKey() + "="
                + URLEncoder.encode(entry.getValue(), StandardCharsets.UTF_8)).collect(Collectors.joining("&"));
        Mac mac = Mac.getInstance("HmacSHA512");
        mac.init(new SecretKeySpec("integration-test-provider-secret".getBytes(StandardCharsets.UTF_8), "HmacSHA512"));
        var request = get("/api/payments/vnpay/" + endpoint).param("vnp_SecureHash",
                HexFormat.of().formatHex(mac.doFinal(payload.getBytes(StandardCharsets.UTF_8))));
        fields.forEach((key, value) -> request.param(key, value));
        return request;
    }

    private User createUser(String handle, RoleName roleName) {
        return userRepository.save(User.builder()
                .fullName(handle)
                .email(handle + "@test.local")
                .passwordHash(passwordEncoder.encode("Password123"))
                .status(UserStatus.ACTIVE)
                .role(roleRepository.findByName(roleName).orElseThrow())
                .build());
    }

    private String bearer(User user) {
        return "Bearer " + tokens.generateAccessToken(user.getId(), user.getEmail(), user.getRole().getName().name());
    }

    private void assertAvailable(LocalDate date, int expected) {
        assertThat(stocks.findByRoomTypeIdAndDate(roomType.getId(), date).orElseThrow().getAvailableCount())
                .isEqualTo(expected);
    }

    private String dates(LocalDate from, LocalDate to) {
        return """
                {"checkIn":"%s","checkOut":"%s"}
                """.formatted(from, to);
    }
}
