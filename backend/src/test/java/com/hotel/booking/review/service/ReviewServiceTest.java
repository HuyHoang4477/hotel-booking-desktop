package com.hotel.booking.review.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.hotel.booking.booking.entity.Booking;
import com.hotel.booking.booking.entity.BookingStatus;
import com.hotel.booking.booking.repository.BookingRepository;
import com.hotel.booking.common.exception.ConflictException;
import com.hotel.booking.common.exception.ForbiddenBookingAccessException;
import com.hotel.booking.common.exception.InvalidBookingStateException;
import com.hotel.booking.inventory.entity.Hotel;
import com.hotel.booking.inventory.entity.RoomType;
import com.hotel.booking.inventory.repository.HotelRepository;
import com.hotel.booking.review.dto.CreateReviewRequest;
import com.hotel.booking.review.dto.HotelReplyRequest;
import com.hotel.booking.review.dto.UpdateReviewRequest;
import com.hotel.booking.review.entity.Review;
import com.hotel.booking.review.repository.ReviewRepository;
import com.hotel.booking.security.CustomUserPrincipal;
import com.hotel.booking.user.entity.Role;
import com.hotel.booking.user.entity.RoleName;
import com.hotel.booking.user.entity.User;
import com.hotel.booking.user.entity.UserStatus;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

@ExtendWith(MockitoExtension.class)
class ReviewServiceTest {

    @Mock
    private ReviewRepository reviewRepository;
    @Mock
    private BookingRepository bookingRepository;
    @Mock
    private HotelRepository hotelRepository;

    private ReviewService reviewService;

    @BeforeEach
    void setUp() {
        reviewService = new ReviewService(reviewRepository, bookingRepository, hotelRepository);
    }

    @Test
    void createsReviewForCheckedOutBookingOwner() {
        Hotel hotel = hotel(10L, "LuxStay Da Nang");
        User guest = user(1L, "Nguyen Van A", RoleName.ROLE_GUEST, null);
        Booking booking = booking(100L, guest, hotel, BookingStatus.CHECKED_OUT);

        when(bookingRepository.findLockedById(100L)).thenReturn(Optional.of(booking));
        when(reviewRepository.existsByBookingId(100L)).thenReturn(false);
        when(reviewRepository.save(any(Review.class))).thenAnswer(inv -> {
            Review r = inv.getArgument(0);
            r.setId(500L);
            return r;
        });

        var res = reviewService.create(new CreateReviewRequest(100L, 5, "  Phòng sạch đẹp  "), new CustomUserPrincipal(guest));

        assertThat(res.id()).isEqualTo(500L);
        assertThat(res.hotelId()).isEqualTo(10L);
        assertThat(res.rating()).isEqualTo(5);
        assertThat(res.comment()).isEqualTo("Phòng sạch đẹp");
    }

    @Test
    void rejectsReviewWhenBookingNotCheckedOut() {
        Hotel hotel = hotel(10L, "LuxStay Da Nang");
        User guest = user(1L, "Guest", RoleName.ROLE_GUEST, null);
        Booking booking = booking(100L, guest, hotel, BookingStatus.CONFIRMED);

        when(bookingRepository.findLockedById(100L)).thenReturn(Optional.of(booking));

        assertThatThrownBy(() -> reviewService.create(new CreateReviewRequest(100L, 4, "Good"), new CustomUserPrincipal(guest)))
                .isInstanceOf(InvalidBookingStateException.class);
    }

    @Test
    void rejectsReviewByNonOwner() {
        Hotel hotel = hotel(10L, "LuxStay Da Nang");
        User owner = user(1L, "Owner", RoleName.ROLE_GUEST, null);
        User other = user(2L, "Other", RoleName.ROLE_GUEST, null);
        Booking booking = booking(100L, owner, hotel, BookingStatus.CHECKED_OUT);

        when(bookingRepository.findLockedById(100L)).thenReturn(Optional.of(booking));

        assertThatThrownBy(() -> reviewService.create(new CreateReviewRequest(100L, 5, "Nice"), new CustomUserPrincipal(other)))
                .isInstanceOf(ForbiddenBookingAccessException.class);
    }

    @Test
    void rejectsDuplicateReviewForSameBooking() {
        Hotel hotel = hotel(10L, "LuxStay Da Nang");
        User guest = user(1L, "Guest", RoleName.ROLE_GUEST, null);
        Booking booking = booking(100L, guest, hotel, BookingStatus.CHECKED_OUT);

        when(bookingRepository.findLockedById(100L)).thenReturn(Optional.of(booking));
        when(reviewRepository.existsByBookingId(100L)).thenReturn(true);

        assertThatThrownBy(() -> reviewService.create(new CreateReviewRequest(100L, 5, "Again"), new CustomUserPrincipal(guest)))
                .isInstanceOf(ConflictException.class);
    }

    @Test
    void allowsStaffToReplyOnlyToAssignedHotel() {
        Hotel hotel1 = hotel(10L, "Hotel 1");
        Hotel hotel2 = hotel(20L, "Hotel 2");
        User guest = user(1L, "Guest", RoleName.ROLE_GUEST, null);
        User staffHotel1 = user(2L, "Staff 1", RoleName.ROLE_STAFF, hotel1);
        User staffHotel2 = user(3L, "Staff 2", RoleName.ROLE_STAFF, hotel2);
        Booking booking = booking(100L, guest, hotel1, BookingStatus.CHECKED_OUT);
        Review review = Review.builder().booking(booking).hotel(hotel1).user(guest).rating((short) 4).build();
        review.setId(500L);

        when(reviewRepository.findById(500L)).thenReturn(Optional.of(review));
        when(reviewRepository.save(any(Review.class))).thenAnswer(inv -> inv.getArgument(0));

        var replied = reviewService.reply(500L, new HotelReplyRequest("Cảm ơn quý khách!"), new CustomUserPrincipal(staffHotel1));
        assertThat(replied.hotelReply()).isEqualTo("Cảm ơn quý khách!");
        assertThat(replied.repliedByName()).isEqualTo("Staff 1");

        assertThatThrownBy(() -> reviewService.reply(500L, new HotelReplyRequest("Unauthorized"), new CustomUserPrincipal(staffHotel2)))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void allowsOwnerAndAdminToDeleteReview() {
        Hotel hotel = hotel(10L, "Hotel 1");
        User guest = user(1L, "Guest", RoleName.ROLE_GUEST, null);
        User other = user(2L, "Other", RoleName.ROLE_GUEST, null);
        User admin = user(3L, "Admin", RoleName.ROLE_ADMIN, null);
        Booking booking = booking(100L, guest, hotel, BookingStatus.CHECKED_OUT);
        Review review = Review.builder().booking(booking).hotel(hotel).user(guest).rating((short) 3).build();
        review.setId(500L);

        when(reviewRepository.findById(500L)).thenReturn(Optional.of(review));

        assertThatThrownBy(() -> reviewService.update(500L, new UpdateReviewRequest(5, "Hack"), new CustomUserPrincipal(other)))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> reviewService.delete(500L, new CustomUserPrincipal(other)))
                .isInstanceOf(AccessDeniedException.class);

        reviewService.delete(500L, new CustomUserPrincipal(admin));
        verify(reviewRepository).delete(review);
    }

    private Hotel hotel(Long id, String name) {
        Hotel h = Hotel.builder().name(name).address("123 Street").active(true).build();
        h.setId(id);
        return h;
    }

    private User user(Long id, String name, RoleName roleName, Hotel assignedHotel) {
        Role role = new Role();
        role.setName(roleName);
        User u = User.builder().fullName(name).email(name.toLowerCase().replace(" ", "") + "@test.com")
                .passwordHash("hash").status(UserStatus.ACTIVE).role(role).assignedHotel(assignedHotel).build();
        u.setId(id);
        return u;
    }

    private Booking booking(Long id, User user, Hotel hotel, BookingStatus status) {
        RoomType rt = RoomType.builder().hotel(hotel).name("Deluxe").build();
        rt.setId(1L);
        Booking b = Booking.builder().code("BK202612200001").user(user).roomType(rt).status(status).build();
        b.setId(id);
        return b;
    }
}
