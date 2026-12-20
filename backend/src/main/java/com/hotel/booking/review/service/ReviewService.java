package com.hotel.booking.review.service;

import com.hotel.booking.booking.entity.Booking;
import com.hotel.booking.booking.entity.BookingStatus;
import com.hotel.booking.booking.repository.BookingRepository;
import com.hotel.booking.common.exception.ConflictException;
import com.hotel.booking.common.exception.ForbiddenBookingAccessException;
import com.hotel.booking.common.exception.InvalidBookingStateException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.inventory.repository.HotelRepository;
import com.hotel.booking.review.dto.CreateReviewRequest;
import com.hotel.booking.review.dto.HotelReplyRequest;
import com.hotel.booking.review.dto.HotelReviewsResponse;
import com.hotel.booking.review.dto.ReviewResponse;
import com.hotel.booking.review.dto.UpdateReviewRequest;
import com.hotel.booking.review.entity.Review;
import com.hotel.booking.review.repository.ReviewRepository;
import com.hotel.booking.security.CustomUserPrincipal;
import com.hotel.booking.user.entity.RoleName;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReviewService {

    private final ReviewRepository reviewRepository;
    private final BookingRepository bookingRepository;
    private final HotelRepository hotelRepository;

    public ReviewService(ReviewRepository reviewRepository,
                         BookingRepository bookingRepository,
                         HotelRepository hotelRepository) {
        this.reviewRepository = reviewRepository;
        this.bookingRepository = bookingRepository;
        this.hotelRepository = hotelRepository;
    }

    @Transactional
    public ReviewResponse create(CreateReviewRequest request, CustomUserPrincipal principal) {
        Booking booking = bookingRepository.findLockedById(request.bookingId())
                .orElseThrow(() -> new ResourceNotFoundException("Booking", request.bookingId()));

        if (!booking.getUser().getId().equals(principal.getUserId())) {
            throw new ForbiddenBookingAccessException();
        }
        if (booking.getStatus() != BookingStatus.CHECKED_OUT) {
            throw new InvalidBookingStateException("Chỉ có thể đánh giá sau khi đã trả phòng.");
        }
        if (reviewRepository.existsByBookingId(booking.getId())) {
            throw new ConflictException("Đặt phòng này đã được đánh giá.");
        }

        Review review = Review.builder()
                .booking(booking)
                .hotel(booking.getRoomType().getHotel())
                .user(booking.getUser())
                .rating(request.rating().shortValue())
                .comment(normalizeText(request.comment()))
                .build();

        return new ReviewResponse(reviewRepository.save(review));
    }

    @Transactional
    public ReviewResponse update(Long reviewId, UpdateReviewRequest request, CustomUserPrincipal principal) {
        Review review = reviewRepository.findById(reviewId)
                .orElseThrow(() -> new ResourceNotFoundException("Review", reviewId));

        if (!review.getUser().getId().equals(principal.getUserId())) {
            throw new AccessDeniedException("Bạn chỉ có thể chỉnh sửa đánh giá của chính mình.");
        }

        review.setRating(request.rating().shortValue());
        review.setComment(normalizeText(request.comment()));
        return new ReviewResponse(reviewRepository.save(review));
    }

    @Transactional
    public void delete(Long reviewId, CustomUserPrincipal principal) {
        Review review = reviewRepository.findById(reviewId)
                .orElseThrow(() -> new ResourceNotFoundException("Review", reviewId));

        boolean isAdmin = principal.getUser().getRole().getName() == RoleName.ROLE_ADMIN;
        boolean isOwner = review.getUser().getId().equals(principal.getUserId());
        if (!isAdmin && !isOwner) {
            throw new AccessDeniedException("Bạn không có quyền xóa đánh giá này.");
        }

        reviewRepository.delete(review);
    }

    @Transactional
    public ReviewResponse reply(Long reviewId, HotelReplyRequest request, CustomUserPrincipal principal) {
        Review review = reviewRepository.findById(reviewId)
                .orElseThrow(() -> new ResourceNotFoundException("Review", reviewId));

        RoleName role = principal.getUser().getRole().getName();
        boolean canReply = role == RoleName.ROLE_ADMIN
                || (role == RoleName.ROLE_STAFF
                && principal.getUser().getAssignedHotel() != null
                && principal.getUser().getAssignedHotel().getId().equals(review.getHotel().getId()));
        if (!canReply) {
            throw new AccessDeniedException("Bạn chỉ có thể phản hồi đánh giá thuộc khách sạn được phân công.");
        }

        review.setHotelReply(request.reply().trim());
        review.setRepliedBy(principal.getUser());
        review.setRepliedAt(Instant.now());
        return new ReviewResponse(reviewRepository.save(review));
    }

    @Transactional(readOnly = true)
    public HotelReviewsResponse getHotelReviews(Long hotelId) {
        if (!hotelRepository.existsById(hotelId)) {
            throw new ResourceNotFoundException("Hotel", hotelId);
        }
        List<Review> reviews = reviewRepository.findByHotelIdWithDetails(hotelId);
        Map<Integer, Long> breakdown = new LinkedHashMap<>();
        for (int star = 5; star >= 1; star--) {
            breakdown.put(star, 0L);
        }
        long sum = 0;
        for (Review r : reviews) {
            int star = r.getRating().intValue();
            sum += star;
            breakdown.merge(star, 1L, Long::sum);
        }
        double avg = reviews.isEmpty() ? 0.0 : Math.round((sum * 10.0) / reviews.size()) / 10.0;
        List<ReviewResponse> items = reviews.stream().map(ReviewResponse::new).toList();
        return new HotelReviewsResponse(hotelId, avg, reviews.size(), breakdown, items);
    }

    @Transactional(readOnly = true)
    public List<ReviewResponse> myReviews(Long userId) {
        return reviewRepository.findByUserIdWithDetails(userId).stream()
                .map(ReviewResponse::new)
                .toList();
    }

    @Transactional(readOnly = true)
    public Optional<ReviewResponse> getByBookingId(Long bookingId) {
        return reviewRepository.findByBookingId(bookingId).map(ReviewResponse::new);
    }

    @Transactional(readOnly = true)
    public List<ReviewResponse> listAll(Long hotelId) {
        return reviewRepository.findAllWithDetails(hotelId).stream()
                .map(ReviewResponse::new)
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<Long, ReviewRepository.HotelRatingStats> getAllHotelRatingStats() {
        Map<Long, ReviewRepository.HotelRatingStats> map = new LinkedHashMap<>();
        for (var stats : reviewRepository.findAllHotelRatingStats()) {
            map.put(stats.getHotelId(), stats);
        }
        return map;
    }

    @Transactional(readOnly = true)
    public Optional<ReviewRepository.HotelRatingStats> getHotelRatingStats(Long hotelId) {
        return reviewRepository.findHotelRatingStats(hotelId);
    }

    private String normalizeText(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
