package com.hotel.booking.inventory.service;

import com.hotel.booking.availability.service.AvailabilityService;
import com.hotel.booking.booking.repository.BookingRepository;
import com.hotel.booking.common.exception.BadRequestException;
import com.hotel.booking.common.exception.ConflictException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.inventory.dto.CreateRoomTypeRequest;
import com.hotel.booking.inventory.dto.UpdateRoomTypeRequest;
import com.hotel.booking.inventory.entity.Hotel;
import com.hotel.booking.inventory.entity.RoomType;
import com.hotel.booking.inventory.repository.AmenityRepository;
import com.hotel.booking.inventory.repository.RoomTypeRepository;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RoomTypeService {

    private final RoomTypeRepository roomTypeRepository;
    private final HotelService hotelService;
    private final AvailabilityService availabilityService;

    private final BookingRepository bookingRepository;
    private final AmenityRepository amenityRepository;

    public RoomTypeService(RoomTypeRepository roomTypeRepository, HotelService hotelService,
                           AvailabilityService availabilityService, BookingRepository bookingRepository,
                           AmenityRepository amenityRepository) {
        this.roomTypeRepository = roomTypeRepository;
        this.hotelService = hotelService;
        this.availabilityService = availabilityService;
        this.bookingRepository = bookingRepository;
        this.amenityRepository = amenityRepository;
    }

    @Transactional
    public RoomType create(CreateRoomTypeRequest request) {
        Hotel hotel = hotelService.findById(request.getHotelId());

        RoomType roomType = RoomType.builder()
                .hotel(hotel)
                .name(request.getName().trim())
                .description(request.getDescription())
                .standardOccupancy(request.getStandardOccupancy())
                .maxOccupancy(request.getMaxOccupancy())
                .basePricePerNight(request.getBasePricePerNight())
                .imageUrl(request.getImageUrl())
                .build();
        updateAmenities(roomType, request.getAmenityIds());
        roomType = roomTypeRepository.save(roomType);

        // Khoi tao san Availability Matrix cho ca horizon (chua co Room nao -> total=available=0,
        // se tu tang khi Admin them Room qua RoomService.create()).
        availabilityService.syncCapacityForRoomType(roomType.getId());

        return roomType;
    }

    @Transactional
    public RoomType update(Long id, UpdateRoomTypeRequest request) {
        RoomType roomType = lockActive(id);
        roomType.setName(request.getName().trim());
        roomType.setDescription(request.getDescription());
        roomType.setStandardOccupancy(request.getStandardOccupancy());
        roomType.setMaxOccupancy(request.getMaxOccupancy());
        roomType.setBasePricePerNight(request.getBasePricePerNight());
        roomType.setImageUrl(request.getImageUrl());
        updateAmenities(roomType, request.getAmenityIds());
        return roomTypeRepository.save(roomType);
    }

    private void updateAmenities(RoomType roomType, Set<Long> ids) {
        if (ids == null) {
            return;
        }
        var amenities = amenityRepository.findAllById(ids);
        if (amenities.size() != ids.size()) {
            throw new BadRequestException("Tiện nghi không tồn tại.");
        }
        roomType.getAmenities().clear();
        roomType.getAmenities().addAll(amenities);
    }

    @Transactional
    public void delete(Long id) {
        RoomType roomType = lockActive(id);
        if (bookingRepository.existsByRoomTypeIdAndStatusIn(id, BookingRepository.ACTIVE_STATUSES)) {
            throw new ConflictException("Loại phòng còn đặt phòng đang hoạt động.");
        }
        roomType.setActive(false);
    }

    @Transactional(readOnly = true)
    public List<RoomType> findByHotel(Long hotelId) {
        var roomTypes = hotelId != null ? roomTypeRepository.findByHotelId(hotelId) : roomTypeRepository.findAll();
        return roomTypes.stream().filter(RoomType::isActive).toList();
    }

    RoomType lockActive(Long id) {
        return roomTypeRepository.lockActiveById(id)
                .orElseThrow(() -> new ResourceNotFoundException("RoomType", id));
    }

    @Transactional(readOnly = true)
    public RoomType findById(Long id) {
        return roomTypeRepository.findByIdAndActiveTrue(id)
                .orElseThrow(() -> new ResourceNotFoundException("RoomType", id));
    }
}
