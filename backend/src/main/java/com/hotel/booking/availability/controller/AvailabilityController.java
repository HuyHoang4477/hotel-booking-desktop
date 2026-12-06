package com.hotel.booking.availability.controller;

import com.hotel.booking.availability.dto.AvailabilitySearchResponse;
import com.hotel.booking.availability.service.AvailabilityService;
import com.hotel.booking.common.exception.InvalidDateRangeException;
import com.hotel.booking.inventory.repository.AmenityRepository;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Set;
import org.springframework.data.domain.Sort;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Endpoint PUBLIC (permitAll trong SecurityConfig) - khach chua dang nhap
 * van tim kiem duoc phong trong (xem ma tran vai tro muc 6.1 tai lieu
 * thiet ke: PUBLIC duoc phep tim kiem).
 */
@RestController
@RequestMapping("/api/availability")
public class AvailabilityController {

    private final AvailabilityService availabilityService;

    private final AmenityRepository amenityRepository;

    public AvailabilityController(AvailabilityService availabilityService, AmenityRepository amenityRepository) {
        this.availabilityService = availabilityService;
        this.amenityRepository = amenityRepository;
    }

    @GetMapping("/amenities")
    public List<AmenityOption> amenities() {
        return amenityRepository.findAll(Sort.by("name")).stream()
                .map(amenity -> new AmenityOption(amenity.getId(), amenity.getName()))
                .toList();
    }

    public record AmenityOption(Long id, String name) {}


    @GetMapping("/search")
    public List<AvailabilitySearchResponse> search(
            @RequestParam(required = false) Long hotelId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkIn,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate checkOut,
            @RequestParam(defaultValue = "1") int guests,
            @RequestParam(defaultValue = "1") int rooms,
            @RequestParam(required = false) BigDecimal minPrice,
            @RequestParam(required = false) BigDecimal maxPrice,
            @RequestParam(required = false) Set<Long> amenityIds) {

        if (guests < 1) {
            throw new InvalidDateRangeException("So khach phai >= 1");
        }
        if (rooms < 1) {
            throw new InvalidDateRangeException("So phong yeu cau phai >= 1");
        }

        return availabilityService.search(hotelId, checkIn, checkOut, guests, rooms,
                        minPrice, maxPrice, amenityIds == null ? Set.of() : amenityIds).stream()
                .map(AvailabilitySearchResponse::new)
                .toList();
    }
}