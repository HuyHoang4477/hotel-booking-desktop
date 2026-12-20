package com.hotel.booking.inventory.dto;

import com.hotel.booking.inventory.entity.Hotel;
import java.util.Collections;
import java.util.List;
import lombok.Getter;

@Getter
public class HotelResponse {
    private final Long id;
    private final String name;
    private final String address;
    private final String phone;
    private final boolean active;
    private final String coverImageUrl;
    private final List<HotelImageResponse> images;
    private final Double averageRating;
    private final long reviewCount;

    public HotelResponse(Hotel hotel) {
        this(hotel, null, 0L);
    }

    public HotelResponse(Hotel hotel, Double averageRating, long reviewCount) {
        this.id = hotel.getId();
        this.name = hotel.getName();
        this.address = hotel.getAddress();
        this.phone = hotel.getPhone();
        this.active = hotel.getActive() != null ? hotel.getActive() : true;
        this.averageRating = averageRating != null ? Math.round(averageRating * 10.0) / 10.0 : null;
        this.reviewCount = reviewCount;
        if (hotel.getImages() != null && !hotel.getImages().isEmpty()) {
            this.images = hotel.getImages().stream().map(HotelImageResponse::new).toList();
            this.coverImageUrl = hotel.getImages().stream()
                    .filter(img -> Boolean.TRUE.equals(img.getPrimary()))
                    .map(img -> img.getImageUrl())
                    .findFirst()
                    .orElse(hotel.getImages().get(0).getImageUrl());
        } else {
            this.images = Collections.emptyList();
            this.coverImageUrl = null;
        }
    }
}