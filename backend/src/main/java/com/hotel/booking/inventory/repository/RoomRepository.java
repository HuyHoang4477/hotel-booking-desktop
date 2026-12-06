package com.hotel.booking.inventory.repository;

import com.hotel.booking.inventory.entity.Room;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface RoomRepository extends JpaRepository<Room, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Room r where r.id = :id and r.active = true")
    Optional<Room> lockActiveById(Long id);

    List<Room> findByRoomTypeIdAndActiveTrue(Long roomTypeId);
    long countByRoomTypeIdAndActiveTrue(Long roomTypeId);
}
