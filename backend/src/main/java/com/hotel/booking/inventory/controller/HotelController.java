package com.hotel.booking.inventory.controller;

import com.hotel.booking.inventory.dto.CreateHotelRequest;
import com.hotel.booking.inventory.dto.HotelResponse;
import com.hotel.booking.inventory.dto.HotelImageResponse;
import com.hotel.booking.inventory.service.HotelImageService;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;
import com.hotel.booking.inventory.dto.UpdateHotelRequest;
import com.hotel.booking.inventory.service.HotelService;
import com.hotel.booking.review.service.ReviewService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/hotels")
public class HotelController {

    private final HotelService hotelService;

    private final HotelImageService imageService;

    private final ReviewService reviewService;

    public HotelController(HotelService hotelService, HotelImageService imageService, ReviewService reviewService) {
        this.hotelService = hotelService;
        this.imageService = imageService;
        this.reviewService = reviewService;
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PostMapping(value = "/{id}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<HotelImageResponse> uploadImage(@PathVariable Long id, @RequestParam MultipartFile file) {
        return ResponseEntity.status(HttpStatus.CREATED).body(new HotelImageResponse(imageService.upload(id, file)));
    }

    @GetMapping("/{id}/images/{imageId}")
    public ResponseEntity<byte[]> getImage(@PathVariable Long id, @PathVariable Long imageId) {
        var image = imageService.get(id, imageId);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(image.contentType()))
                .header("X-Content-Type-Options", "nosniff").body(image.bytes());
    }

    @PreAuthorize("hasRole('ADMIN')")
    @DeleteMapping("/{id}/images/{imageId}")
    public ResponseEntity<Void> deleteImage(@PathVariable Long id, @PathVariable Long imageId) {
        imageService.delete(id, imageId);
        return ResponseEntity.noContent().build();
    }

    // GET la public (xem SecurityConfig) - PUBLIC/GUEST deu xem duoc danh sach hotel
    @GetMapping
    public List<HotelResponse> list() {
        var statsByHotel = reviewService.getAllHotelRatingStats();
        return hotelService.findAll().stream()
                .map(hotel -> {
                    var stats = statsByHotel.get(hotel.getId());
                    return stats == null
                            ? new HotelResponse(hotel)
                            : new HotelResponse(hotel, stats.getAverageRating(), stats.getReviewCount());
                })
                .toList();
    }

    @GetMapping("/{id}")
    public HotelResponse get(@PathVariable Long id) {
        var hotel = hotelService.findById(id);
        return reviewService.getHotelRatingStats(id)
                .map(stats -> new HotelResponse(hotel, stats.getAverageRating(), stats.getReviewCount()))
                .orElseGet(() -> new HotelResponse(hotel));
    }

    // Chi ADMIN duoc tao Hotel (muc 6.1 ma tran vai tro)
    @PreAuthorize("hasRole('ADMIN')")
    @PostMapping
    public ResponseEntity<HotelResponse> create(@Valid @RequestBody CreateHotelRequest request) {
        var created = hotelService.create(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(new HotelResponse(created));
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping("/{id}")
    public HotelResponse update(@PathVariable Long id, @Valid @RequestBody UpdateHotelRequest request) {
        return new HotelResponse(hotelService.update(id, request));
    }

    /** Soft-delete: set active=false thay vi xoa han (tranh mat du lieu booking lien quan) */
    @PreAuthorize("hasRole('ADMIN')")
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        hotelService.delete(id);
        return ResponseEntity.noContent().build();
    }
}