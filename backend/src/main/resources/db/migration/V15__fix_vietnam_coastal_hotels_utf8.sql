-- V15: Fix UTF-8 mojibake introduced by V14 in hotel_image captions, room_type descriptions,
-- and room_type_amenity links for hotels 9..18 / room types 19..38.

-- 1. Fix Hotel Image captions (hotels 9..18)
UPDATE hotel_image SET caption = v.caption
FROM (VALUES
    -- Hotel 9: Novotel Ha Long Bay
    (9,  1, 'Novotel Ha Long Bay - Bãi Cháy, view vịnh Hạ Long'),
    (9,  2, 'Hồ bơi ngoài trời nhìn ra vịnh di sản'),
    (9,  3, 'Không gian phòng nghỉ hiện đại chuẩn quốc tế'),

    -- Hotel 10: Hyatt Place Ha Long Bay
    (10, 1, 'Hyatt Place Ha Long Bay - Bãi Cháy'),
    (10, 2, 'Sảnh đón tiếp tinh tế và khu lounge thư giãn'),
    (10, 3, 'Phòng King rộng rãi tiện nghi cho công tác và nghỉ dưỡng'),

    -- Hotel 11: Melia Vinpearl Hai Phong Rivera
    (11, 1, 'Meliá Vinpearl Hai Phong Rivera phong cách tân cổ điển'),
    (11, 2, 'Khuôn viên xanh mát bên sông Cấm'),
    (11, 3, 'YHI Spa & chăm sóc sức khỏe chuẩn 5 sao'),

    -- Hotel 12: Pullman Hai Phong Grand Hotel
    (12, 1, 'Pullman Hai Phong Grand Hotel trung tâm thành phố cảng'),
    (12, 2, 'Tổ hợp lưu trú và hội nghị cao cấp'),
    (12, 3, 'Nhà hàng ẩm thực quốc tế và Rooftop Bar'),

    -- Hotel 13: Cozy An Boutique Hotel Hoian
    (13, 1, 'Cozy An Boutique Hotel - Cẩm Châu, gần phố cổ Hội An'),
    (13, 2, 'Không gian boutique ấm cúng giữa lòng Hội An'),
    (13, 3, 'Phòng Superior ban công thoáng đãng'),

    -- Hotel 14: Shining Riverside Hoi An Resort & Spa
    (14, 1, 'Shining Riverside Hoi An Resort & Spa - view đồng xanh thanh bình'),
    (14, 2, 'Hồ bơi ngoài trời và không gian nghỉ dưỡng ven sông'),
    (14, 3, 'Phòng Deluxe view cánh đồng lúa Cẩm Châu'),

    -- Hotel 15: Sunset Beach Resort & Spa Phu Quoc
    (15, 1, 'Sunset Beach Resort & Spa - mặt biển Dương Tơ, Phú Quốc'),
    (15, 2, 'Bãi biển riêng ngắm hoàng hôn tuyệt đẹp tại Phú Quốc'),
    (15, 3, 'Hồ bơi vô cực sát biển và Beach Bar sôi động'),

    -- Hotel 16: Muong Thanh Luxury Phu Quoc Hotel
    (16, 1, 'Muong Thanh Luxury Phu Quoc - khu phức hợp Bãi Trường'),
    (16, 2, 'Hồ bơi rộng lớn cùng tiện ích nghỉ dưỡng gia đình'),
    (16, 3, 'Phòng Deluxe tầng cao ban công hướng núi và biển'),

    -- Hotel 17: Vinpearl Beachfront Nha Trang
    (17, 1, 'Vinpearl Beachfront Nha Trang - mặt biển đường Trần Phú'),
    (17, 2, 'Hồ bơi vô cực nhìn thẳng ra vịnh Nha Trang'),
    (17, 3, 'Căn hộ Studio 42m2 rộng rãi tiện nghi cho gia đình'),

    -- Hotel 18: Muong Thanh Luxury Nha Trang Hotel
    (18, 1, 'Muong Thanh Luxury Nha Trang - 60 Trần Phú sát biển'),
    (18, 2, 'Vị trí trung tâm chỉ cách bãi biển Nha Trang vài bước chân'),
    (18, 3, 'Phòng Deluxe hướng thành phố và vịnh biển')
) AS v(hotel_id, display_order, caption)
WHERE hotel_image.hotel_id = v.hotel_id
  AND hotel_image.display_order = v.display_order;

-- 2. Fix Room Type descriptions (room types 19..38)
UPDATE room_type SET description = v.description
FROM (VALUES
    -- Hotel 9: Novotel Ha Long Bay
    (19, 'Phòng 2 giường đơn hiện đại, cách bãi biển Bãi Cháy 550m, miễn phí hủy phòng linh hoạt.'),
    (20, 'Suite ban công rộng ngắm toàn cảnh vịnh Hạ Long, bao gồm buffet sáng cao cấp.'),

    -- Hotel 10: Hyatt Place Ha Long Bay
    (21, 'Phòng giường King tiêu chuẩn Hyatt, có sofa corner thư giãn và tầm nhìn Bãi Cháy.'),
    (22, 'Không gian 68m2 tách biệt phòng khách, lý tưởng cho gia đình hoặc công tác dài ngày.'),

    -- Hotel 11: Melia Vinpearl Hai Phong Rivera
    (23, 'Phòng Deluxe 1 giường đôi hoặc 2 giường đơn phong cách tân cổ điển, bao gồm ăn sáng.'),
    (24, 'Suite sang trọng nhìn ra khu đô thị ven sông Vinhomes Imperia, bồn tắm độc lập.'),

    -- Hotel 12: Pullman Hai Phong Grand Hotel
    (25, 'Phòng Superior 2 giường đơn chuẩn Pullman ngay trung tâm Hải Phòng, cách trung tâm 800m.'),
    (26, 'Suite cao cấp có quyền sử dụng Executive Lounge và tầm nhìn bao quát trung tâm thành phố.'),

    -- Hotel 13: Cozy An Boutique Hotel Hoian
    (27, 'Phòng boutique tinh tế cách phố cổ Hội An 1km, bao gồm bữa sáng và xe đạp miễn phí.'),
    (28, 'Phòng gia đình rộng 55m2 cho 4 khách, ban công nhìn ra hồ bơi boutique yên tĩnh.'),

    -- Hotel 14: Shining Riverside Hoi An Resort & Spa
    (29, 'Phòng Deluxe view cánh đồng xanh Cẩm Châu yên bình, bao gồm bữa sáng tự chọn.'),
    (30, 'Phòng nghỉ dưỡng ven sông có ban công lớn ngắm hoàng hôn Hội An và ưu đãi spa.'),

    -- Hotel 15: Sunset Beach Resort & Spa Phu Quoc
    (31, 'Phòng Deluxe rộng với 1 giường King & 2 giường đơn, sát biển Dương Tơ Phú Quốc.'),
    (32, 'Suite trực diện biển ngắm trọn hoàng hôn đảo ngọc, ban công riêng và bữa sáng cao cấp.'),

    -- Hotel 16: Muong Thanh Luxury Phu Quoc Hotel
    (33, 'Phòng 2 giường đơn tầng cao có ban công hướng núi, bao gồm bữa sáng buffet.'),
    (34, 'Căn Suite gia đình 70m2 gần Bãi Trường, đầy đủ tiện nghi nghỉ dưỡng 5 sao.'),

    -- Hotel 17: Vinpearl Beachfront Nha Trang
    (35, 'Căn hộ Studio 42m2 hai giường đơn ngay mặt biển Trần Phú, miễn phí hủy linh hoạt.'),
    (36, 'Căn hộ 2 phòng ngủ hướng trực diện vịnh Nha Trang, phù hợp gia đình hoặc nhóm bạn.'),

    -- Hotel 18: Muong Thanh Luxury Nha Trang Hotel
    (37, 'Phòng 1 giường King hướng thành phố, cách biển Nha Trang 250m, bao gồm bữa sáng.'),
    (38, 'Suite hướng biển trực diện đường Trần Phú, phòng khách rộng và bồn tắm thư giãn.')
) AS v(id, description)
WHERE room_type.id = v.id;

-- 3. Re-link Amenities to ALL Room Types (1..38) using proper UTF-8 Vietnamese amenity names
INSERT INTO room_type_amenity (room_type_id, amenity_id)
SELECT rt.id, a.id
FROM room_type rt
JOIN amenity a ON (
    a.name IN ('Wi-Fi Tốc độ cao', 'Buffet sáng cao cấp', 'Dịch vụ phòng 24/7', 'Bãi đỗ xe miễn phí')
    OR (a.name IN ('Hồ bơi vô cực', 'Spa & Massage trị liệu', 'Phòng Gym & Yoga') AND rt.base_price_per_night >= 1100000)
    OR (a.name = 'Bãi biển riêng' AND rt.hotel_id IN (1, 2, 6, 8, 9, 10, 15, 16, 17, 18))
    OR (a.name IN ('Đưa đón sân bay', 'Bar & Lounge tầng thượng') AND rt.base_price_per_night >= 2200000)
)
ON CONFLICT DO NOTHING;
