package com.hotel.booking.inventory.service;

import com.hotel.booking.common.exception.BadRequestException;
import com.hotel.booking.common.exception.ResourceNotFoundException;
import com.hotel.booking.inventory.entity.HotelImage;
import com.hotel.booking.inventory.repository.HotelImageRepository;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
@RequiredArgsConstructor
public class HotelImageService {
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private static final int MAX_PIXELS = 8_000_000;
    private static final int MAX_IMAGES = 20;

    private final HotelService hotelService;
    private final HotelImageRepository imageRepository;
    private final JdbcClient jdbc;

    @Transactional
    public HotelImage upload(Long hotelId, MultipartFile file) {
        UploadedImage upload = readImage(file);
        var hotel = hotelService.lockById(hotelId);
        if (hotel.getImages().size() >= MAX_IMAGES) {
            throw new BadRequestException("Mỗi khách sạn được lưu tối đa 20 ảnh.");
        }
        var image = imageRepository.saveAndFlush(HotelImage.builder()
                .hotel(hotel)
                .imageUrl("")
                .primary(hotel.getImages().isEmpty())
                .displayOrder(hotel.getImages().stream().mapToInt(HotelImage::getDisplayOrder).max().orElse(-1) + 1)
                .build());
        image.setImageUrl("/api/backend/hotels/" + hotelId + "/images/" + image.getId());
        jdbc.sql("insert into hotel_image_upload (hotel_image_id, content_type, content) values (?, ?, ?)")
                .param(image.getId()).param(upload.contentType()).param(upload.bytes()).update();
        return image;
    }

    @Transactional(readOnly = true)
    public UploadedImage get(Long hotelId, Long imageId) {
        return jdbc.sql("""
                select u.content_type, u.content from hotel_image_upload u
                join hotel_image i on i.id = u.hotel_image_id
                where i.hotel_id = ? and i.id = ?
                """)
                .param(hotelId).param(imageId)
                .query((rs, row) -> new UploadedImage(rs.getString(1), rs.getBytes(2)))
                .optional().orElseThrow(() -> new ResourceNotFoundException("HotelImage", imageId));
    }

    @Transactional
    public void delete(Long hotelId, Long imageId) {
        var hotel = hotelService.lockById(hotelId);
        if (!hotel.getImages().removeIf(image -> image.getId().equals(imageId))) {
            throw new ResourceNotFoundException("HotelImage", imageId);
        }
    }

    private UploadedImage readImage(MultipartFile file) {
        if (file.isEmpty() || file.getSize() > MAX_BYTES) {
            throw new BadRequestException("Chọn ảnh JPG hoặc PNG tối đa 2 MB.");
        }
        try (var input = new MemoryCacheImageInputStream(file.getInputStream())) {
            var readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) {
                throw new BadRequestException("Chỉ hỗ trợ ảnh JPG và PNG.");
            }
            var reader = readers.next();
            try {
                String format = reader.getFormatName().toLowerCase(java.util.Locale.ROOT);
                if (!format.equals("jpeg") && !format.equals("png")) {
                    throw new BadRequestException("Chỉ hỗ trợ ảnh JPG và PNG.");
                }
                reader.setInput(input, true, true);
                if ((long) reader.getWidth(0) * reader.getHeight(0) > MAX_PIXELS) {
                    throw new BadRequestException("Ảnh vượt quá 8 megapixel.");
                }
                BufferedImage image = reader.read(0);
                var encoded = new ByteArrayOutputStream();
                if (!ImageIO.write(image, format, encoded) || encoded.size() > MAX_BYTES) {
                    throw new BadRequestException("Không thể lưu ảnh. Hãy chọn ảnh nhỏ hơn.");
                }
                return new UploadedImage("image/" + format, encoded.toByteArray());
            } finally {
                reader.dispose();
            }
        } catch (IOException ex) {
            throw new BadRequestException("Không thể đọc ảnh.");
        }
    }

    public record UploadedImage(String contentType, byte[] bytes) {}
}
