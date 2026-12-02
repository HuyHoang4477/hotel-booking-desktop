package com.hotel.booking.inventory.repository;

import com.hotel.booking.inventory.entity.RoomType;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface RoomTypeRepository extends JpaRepository<RoomType, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from RoomType r where r.id = :id and r.active = true")
    Optional<RoomType> lockActiveById(Long id);

    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("select r from RoomType r where r.id = :id and r.active = true")
    Optional<RoomType> lockBookableById(Long id);

    @Query(
            "select r.id from RoomType r where r.active = true and r.hotel.active = true order by r.id")
    List<Long> findBookableIds();

    @Query(
            "select r.id from RoomType r where r.active = true and r.hotel.id = :hotelId order by r.id")
    List<Long> findActiveIdsByHotel(Long hotelId);

    @EntityGraph(attributePaths = {"hotel", "amenities"})
    List<RoomType> findByHotelId(Long hotelId);

    @Override
    @EntityGraph(attributePaths = {"hotel", "amenities"})
    List<RoomType> findAll();

    @EntityGraph(attributePaths = {"hotel", "amenities"})
    Optional<RoomType> findByIdAndActiveTrue(Long id);
}
