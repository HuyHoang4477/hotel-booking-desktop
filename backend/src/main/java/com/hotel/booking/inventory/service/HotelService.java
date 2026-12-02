package com.hotel.booking.inventory.service;

import com.hotel.booking.availability.service.AvailabilityService;
import com.hotel.booking.booking.repository.BookingRepository;
import com.hotel.booking.common.exception.ConflictException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.inventory.dto.CreateHotelRequest;
import com.hotel.booking.inventory.dto.UpdateHotelRequest;
import com.hotel.booking.inventory.entity.Hotel;
import com.hotel.booking.inventory.repository.HotelRepository;
import com.hotel.booking.inventory.repository.RoomTypeRepository;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class HotelService {

    private final HotelRepository hotelRepository;

    private final BookingRepository bookingRepository;
    private final RoomTypeRepository roomTypeRepository;
    private final AvailabilityService availabilityService;

    public HotelService(HotelRepository hotelRepository, BookingRepository bookingRepository,
                        RoomTypeRepository roomTypeRepository,
                        AvailabilityService availabilityService) {
        this.hotelRepository = hotelRepository;
        this.bookingRepository = bookingRepository;
        this.roomTypeRepository = roomTypeRepository;
        this.availabilityService = availabilityService;
    }

    @Transactional
    public Hotel create(CreateHotelRequest request) {
        Hotel hotel = Hotel.builder()
                .name(request.getName().trim())
                .address(request.getAddress().trim())
                .phone(request.getPhone())
                .active(true)
                .build();
        return hotelRepository.save(hotel);
    }

    @Transactional
    public Hotel update(Long id, UpdateHotelRequest request) {
        Hotel hotel = lockById(id);
        boolean wasActive = Boolean.TRUE.equals(hotel.getActive());
        if (wasActive && Boolean.FALSE.equals(request.getActive())) {
            ensureCanDeactivate(id);
        }
        hotel.setName(request.getName().trim());
        hotel.setAddress(request.getAddress().trim());
        hotel.setPhone(request.getPhone());
        if (request.getActive() != null) {
            hotel.setActive(request.getActive());
        }
        if (!wasActive && Boolean.TRUE.equals(request.getActive())) {
            roomTypeRepository.findActiveIdsByHotel(id).forEach(availabilityService::syncCapacityForRoomType);
        }
        hotelRepository.save(hotel);
        return findById(id);
    }

    @Transactional
    public void delete(Long id) {
        Hotel hotel = lockById(id);
        ensureCanDeactivate(id);
        hotel.setActive(false);
        hotelRepository.save(hotel);
    }

    Hotel lockById(Long id) {
        return hotelRepository.lockById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", id));
    }

    private void ensureCanDeactivate(Long id) {
        if (bookingRepository.existsByRoomTypeHotelIdAndStatusIn(id, BookingRepository.ACTIVE_STATUSES)) {
            throw new ConflictException("Khách sạn còn đặt phòng đang hoạt động.");
        }
    }

    @Transactional(readOnly = true)
    public List<Hotel> findAll() {
        return hotelRepository.findAllWithImages();
    }

    @Transactional(readOnly = true)
    public Hotel findById(Long id) {
        return hotelRepository.findByIdWithImages(id)
                .orElseThrow(() -> new ResourceNotFoundException("Hotel", id));
    }
}
