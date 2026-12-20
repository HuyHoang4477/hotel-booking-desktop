package com.hotel.booking.review.controller;

import com.hotel.booking.review.dto.CreateReviewRequest;
import com.hotel.booking.review.dto.HotelReplyRequest;
import com.hotel.booking.review.dto.HotelReviewsResponse;
import com.hotel.booking.review.dto.ReviewResponse;
import com.hotel.booking.review.dto.UpdateReviewRequest;
import com.hotel.booking.review.service.ReviewService;
import com.hotel.booking.security.CustomUserPrincipal;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ReviewController {

    private final ReviewService reviewService;

    public ReviewController(ReviewService reviewService) {
        this.reviewService = reviewService;
    }

    // Public (GET /api/hotels/** is permitAll in SecurityConfig)
    @GetMapping("/api/hotels/{hotelId}/reviews")
    public HotelReviewsResponse getHotelReviews(@PathVariable Long hotelId) {
        return reviewService.getHotelReviews(hotelId);
    }

    @PreAuthorize("hasRole('GUEST')")
    @PostMapping("/api/reviews")
    public ResponseEntity<ReviewResponse> create(
            @Valid @RequestBody CreateReviewRequest request,
            @AuthenticationPrincipal CustomUserPrincipal principal) {
        return ResponseEntity.status(HttpStatus.CREATED).body(reviewService.create(request, principal));
    }

    @PreAuthorize("hasRole('GUEST')")
    @GetMapping("/api/reviews/me")
    public List<ReviewResponse> myReviews(@AuthenticationPrincipal CustomUserPrincipal principal) {
        return reviewService.myReviews(principal.getUserId());
    }

    @PreAuthorize("hasAnyRole('GUEST', 'STAFF', 'ADMIN') and @hotelAccess.booking(principal, #bookingId)")
    @GetMapping("/api/reviews/booking/{bookingId}")
    public ResponseEntity<ReviewResponse> getByBooking(@PathVariable Long bookingId) {
        return reviewService.getByBookingId(bookingId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PreAuthorize("hasRole('GUEST')")
    @PutMapping("/api/reviews/{id}")
    public ReviewResponse update(
            @PathVariable Long id,
            @Valid @RequestBody UpdateReviewRequest request,
            @AuthenticationPrincipal CustomUserPrincipal principal) {
        return reviewService.update(id, request, principal);
    }

    @PreAuthorize("hasAnyRole('GUEST', 'ADMIN')")
    @DeleteMapping("/api/reviews/{id}")
    public ResponseEntity<Void> delete(
            @PathVariable Long id,
            @AuthenticationPrincipal CustomUserPrincipal principal) {
        reviewService.delete(id, principal);
        return ResponseEntity.noContent().build();
    }

    @PreAuthorize("hasAnyRole('STAFF', 'ADMIN')")
    @PutMapping("/api/reviews/{id}/reply")
    public ReviewResponse reply(
            @PathVariable Long id,
            @Valid @RequestBody HotelReplyRequest request,
            @AuthenticationPrincipal CustomUserPrincipal principal) {
        return reviewService.reply(id, request, principal);
    }

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/api/admin/reviews")
    public List<ReviewResponse> listAdmin(@RequestParam(required = false) Long hotelId) {
        return reviewService.listAll(hotelId);
    }
}
