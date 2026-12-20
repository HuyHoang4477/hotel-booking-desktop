package com.hotel.booking.review.dto;

import java.util.List;
import java.util.Map;

public record HotelReviewsResponse(
        Long hotelId,
        double averageRating,
        long totalReviews,
        Map<Integer, Long> ratingBreakdown,
        List<ReviewResponse> reviews
) {}
