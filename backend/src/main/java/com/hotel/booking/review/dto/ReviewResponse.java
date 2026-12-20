package com.hotel.booking.review.dto;

import com.hotel.booking.review.entity.Review;
import java.time.Instant;

public record ReviewResponse(
        Long id,
        Long bookingId,
        String bookingCode,
        Long hotelId,
        String hotelName,
        String roomTypeName,
        Long userId,
        String guestName,
        int rating,
        String comment,
        String hotelReply,
        String repliedByName,
        Instant repliedAt,
        Instant createdAt,
        Instant updatedAt
) {
    public ReviewResponse(Review review) {
        this(
                review.getId(),
                review.getBooking().getId(),
                review.getBooking().getCode(),
                review.getHotel().getId(),
                review.getHotel().getName(),
                review.getBooking().getRoomType().getName(),
                review.getUser().getId(),
                review.getUser().getFullName(),
                review.getRating().intValue(),
                review.getComment(),
                review.getHotelReply(),
                review.getRepliedBy() != null ? review.getRepliedBy().getFullName() : null,
                review.getRepliedAt(),
                review.getCreateAt(),
                review.getUpdatedAt()
        );
    }
}
