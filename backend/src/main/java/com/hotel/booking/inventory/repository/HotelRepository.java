package com.hotel.booking.inventory.repository;

import com.hotel.booking.inventory.entity.Hotel;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface HotelRepository extends JpaRepository<Hotel, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select h from Hotel h where h.id = :id")
    Optional<Hotel> lockById(Long id);

    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select h from Hotel h where h.id = :id and h.active = true")
    Optional<Hotel> lockActiveById(Long id);

    @Query("SELECT DISTINCT h FROM Hotel h LEFT JOIN FETCH h.images ORDER BY h.id ASC")
    List<Hotel> findAllWithImages();

    @Query("SELECT h FROM Hotel h LEFT JOIN FETCH h.images WHERE h.id = :id")
    Optional<Hotel> findByIdWithImages(@Param("id") Long id);
}
