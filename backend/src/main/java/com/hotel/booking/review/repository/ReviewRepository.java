package com.hotel.booking.review.repository;

import com.hotel.booking.review.entity.Review;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReviewRepository extends JpaRepository<Review, Long> {

    boolean existsByBookingId(Long bookingId);

    Optional<Review> findByBookingId(Long bookingId);

    @Query("""
            SELECT r FROM Review r
            JOIN FETCH r.user
            JOIN FETCH r.hotel
            JOIN FETCH r.booking b
            JOIN FETCH b.roomType
            LEFT JOIN FETCH r.repliedBy
            WHERE r.hotel.id = :hotelId
            ORDER BY r.createAt DESC
            """)
    List<Review> findByHotelIdWithDetails(@Param("hotelId") Long hotelId);

    @Query("""
            SELECT r FROM Review r
            JOIN FETCH r.user
            JOIN FETCH r.hotel
            JOIN FETCH r.booking b
            JOIN FETCH b.roomType
            LEFT JOIN FETCH r.repliedBy
            WHERE r.user.id = :userId
            ORDER BY r.createAt DESC
            """)
    List<Review> findByUserIdWithDetails(@Param("userId") Long userId);

    @Query("""
            SELECT r FROM Review r
            JOIN FETCH r.user
            JOIN FETCH r.hotel
            JOIN FETCH r.booking b
            JOIN FETCH b.roomType
            LEFT JOIN FETCH r.repliedBy
            WHERE (:hotelId IS NULL OR r.hotel.id = :hotelId)
            ORDER BY r.createAt DESC
            """)
    List<Review> findAllWithDetails(@Param("hotelId") Long hotelId);

    @Query("""
            SELECT r.hotel.id AS hotelId, AVG(CAST(r.rating AS double)) AS averageRating, COUNT(r.id) AS reviewCount
            FROM Review r
            GROUP BY r.hotel.id
            """)
    List<HotelRatingStats> findAllHotelRatingStats();

    @Query("""
            SELECT r.hotel.id AS hotelId, AVG(CAST(r.rating AS double)) AS averageRating, COUNT(r.id) AS reviewCount
            FROM Review r
            WHERE r.hotel.id = :hotelId
            GROUP BY r.hotel.id
            """)
    Optional<HotelRatingStats> findHotelRatingStats(@Param("hotelId") Long hotelId);

    interface HotelRatingStats {
        Long getHotelId();
        Double getAverageRating();
        Long getReviewCount();
    }
}
