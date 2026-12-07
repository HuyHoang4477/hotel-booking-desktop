-- V14: Seed 10 real Vietnam hotels across Ha Long, Hai Phong, Hoi An, Phu Quoc, Nha Trang
-- Collected via browser research (Booking.com) + link amenities across all room types

-- 1. Seed 10 Hotels (IDs 9..18)
INSERT INTO hotel (id, name, address, phone, is_active) VALUES
    -- Ha Long (Quang Ninh)
    (9,  'Novotel Ha Long Bay Hotel', '160 Ha Long, Bai Chay, Ha Long, Quang Ninh', '0203 3848 108', true),
    (10, 'Hyatt Place Ha Long Bay, Bai Chay', '188 Ha Long, Bai Chay, Ha Long, Quang Ninh', '0203 3899 999', true),
    -- Hai Phong
    (11, 'Melia Vinpearl Hai Phong Rivera', 'Manhattan 9, Vinhomes Imperia, Hong Bang, Hai Phong', '0225 3668 899', true),
    (12, 'Pullman Hai Phong Grand Hotel', '12 Tran Phu, May To, Ngo Quyen, Hai Phong', '0225 3266 555', true),
    -- Hoi An (Quang Nam)
    (13, 'Cozy An Boutique Hotel Hoian', '108/2 Dao Duy Tu, Cam Chau, Hoi An, Quang Nam', '0235 3918 668', true),
    (14, 'Shining Riverside Hoi An Resort & Spa', '180 Le Thanh Tong, Cam Chau, Hoi An, Quang Nam', '0235 3926 789', true),
    -- Phu Quoc (Kien Giang)
    (15, 'Sunset Beach Resort & Spa Phu Quoc', '100C/2 Tran Hung Dao, Duong To, Phu Quoc, Kien Giang', '0297 3567 888', true),
    (16, 'Muong Thanh Luxury Phu Quoc Hotel', 'Lo CH1, Khu phuc hop Bai Truong, Duong To, Phu Quoc, Kien Giang', '0297 3645 555', true),
    -- Nha Trang (Khanh Hoa)
    (17, 'Vinpearl Beachfront Nha Trang', '78-80 Tran Phu, Loc Tho, Nha Trang, Khanh Hoa', '0258 3599 099', true),
    (18, 'Muong Thanh Luxury Nha Trang Hotel', '60 Tran Phu, Loc Tho, Nha Trang, Khanh Hoa', '0258 3898 888', true)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    address = EXCLUDED.address,
    phone = EXCLUDED.phone,
    is_active = EXCLUDED.is_active;

SELECT setval('hotel_id_seq', (SELECT MAX(id) FROM hotel));

-- 2. Seed Hotel Images (Primary Booking.com image + gallery)
DELETE FROM hotel_image WHERE hotel_id BETWEEN 9 AND 18;

INSERT INTO hotel_image (hotel_id, image_url, caption, is_primary, display_order) VALUES
    -- Hotel 9: Novotel Ha Long Bay
    (9,  'https://cf.bstatic.com/xdata/images/hotel/max1024x768/914492282.webp?k=2d4e69e99697299c4ed16f40cf7adebfd655b062260ba8dd3e55893d3ba92fb4&o=', 'Novotel Ha Long Bay - BÃ£i ChÃ¡y, view vá»‹nh Háº¡ Long', true, 1),
    (9,  'https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?auto=format&fit=crop&w=1600&q=80', 'Há»“ bÆ¡i ngoÃ i trá»i nhÃ¬n ra vá»‹nh di sáº£n', false, 2),
    (9,  'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1600&q=80', 'KhÃ´ng gian phÃ²ng nghá»‰ hiá»‡n Ä‘áº¡i chuáº©n quá»‘c táº¿', false, 3),

    -- Hotel 10: Hyatt Place Ha Long Bay
    (10, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/785983266.webp?k=021ad0d684db39b75a4c14ad1f07c29e827116b69c0a4a4d78b31b78e44b93c9&o=', 'Hyatt Place Ha Long Bay - BÃ£i ChÃ¡y', true, 1),
    (10, 'https://images.unsplash.com/photo-1582719508461-905c673771fd?auto=format&fit=crop&w=1600&q=80', 'Sáº£nh Ä‘Ã³n tiáº¿p tinh táº¿ vÃ  khu lounge thÆ° giÃ£n', false, 2),
    (10, 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1600&q=80', 'PhÃ²ng King rá»™ng rÃ£i tiá»‡n nghi cho cÃ´ng tÃ¡c vÃ  nghá»‰ dÆ°á»¡ng', false, 3),

    -- Hotel 11: Melia Vinpearl Hai Phong Rivera
    (11, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/945753234.webp?k=623c8194cf860a2f059b5fc3946cc4e70b4b06867ab9d698335119e7d9f2ff02&o=', 'MeliÃ¡ Vinpearl Hai Phong Rivera phong cÃ¡ch tÃ¢n cá»• Ä‘iá»ƒn', true, 1),
    (11, 'https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1600&q=80', 'KhuÃ´n viÃªn xanh mÃ¡t bÃªn sÃ´ng Cáº¥m', false, 2),
    (11, 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1600&q=80', 'YHI Spa & chÄƒm sÃ³c sá»©c khá»e chuáº©n 5 sao', false, 3),

    -- Hotel 12: Pullman Hai Phong Grand Hotel
    (12, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/944408944.webp?k=cc9575ad52a7afc8ae05374d48ab1ef8fe01c3fea0bd6bc2e565b1ea3be19f01&o=', 'Pullman Hai Phong Grand Hotel trung tÃ¢m thÃ nh phá»‘ cáº£ng', true, 1),
    (12, 'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?auto=format&fit=crop&w=1600&q=80', 'Tá»• há»£p lÆ°u trÃº vÃ  há»™i nghá»‹ cao cáº¥p', false, 2),
    (12, 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1600&q=80', 'NhÃ  hÃ ng áº©m thá»±c quá»‘c táº¿ vÃ  Rooftop Bar', false, 3),

    -- Hotel 13: Cozy An Boutique Hotel Hoian
    (13, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/944231060.webp?k=a334fded350d3d129802cddbfc75a37352d00bf2395e8d06126669e46b39aafa&o=', 'Cozy An Boutique Hotel - Cáº©m ChÃ¢u, gáº§n phá»‘ cá»• Há»™i An', true, 1),
    (13, 'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?auto=format&fit=crop&w=1600&q=80', 'KhÃ´ng gian boutique áº¥m cÃºng giá»¯a lÃ²ng Há»™i An', false, 2),
    (13, 'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?auto=format&fit=crop&w=1600&q=80', 'PhÃ²ng Superior ban cÃ´ng thoÃ¡ng Ä‘Ã£ng', false, 3),

    -- Hotel 14: Shining Riverside Hoi An Resort & Spa
    (14, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/930098085.webp?k=e1f6253867b4905653f112f37011e78dc41f004ffd8c1d6a2f5f495434704b9b&o=', 'Shining Riverside Hoi An Resort & Spa - view Ä‘á»“ng xanh thanh bÃ¬nh', true, 1),
    (14, 'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=1600&q=80', 'Há»“ bÆ¡i ngoÃ i trá»i vÃ  khÃ´ng gian nghá»‰ dÆ°á»¡ng ven sÃ´ng', false, 2),
    (14, 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=1600&q=80', 'PhÃ²ng Deluxe view cÃ¡nh Ä‘á»“ng lÃºa Cáº©m ChÃ¢u', false, 3),

    -- Hotel 15: Sunset Beach Resort & Spa Phu Quoc
    (15, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/885915314.webp?k=b293660b58bf68379d92907f39986c50e458a36757a8bf4bd8f99fda770220ca&o=', 'Sunset Beach Resort & Spa - máº·t biá»ƒn DÆ°Æ¡ng TÆ¡, PhÃº Quá»‘c', true, 1),
    (15, 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1600&q=80', 'BÃ£i biá»ƒn riÃªng ngáº¯m hoÃ ng hÃ´n tuyá»‡t Ä‘áº¹p táº¡i PhÃº Quá»‘c', false, 2),
    (15, 'https://images.unsplash.com/photo-1540541338287-41700207dee6?auto=format&fit=crop&w=1600&q=80', 'Há»“ bÆ¡i vÃ´ cá»±c sÃ¡t biá»ƒn vÃ  Beach Bar sÃ´i Ä‘á»™ng', false, 3),

    -- Hotel 16: Muong Thanh Luxury Phu Quoc Hotel
    (16, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/211346048.webp?k=f2482acba6c05f8178e472c2deb2a2a1d6b0e3a3801bcce5bdce509a0fcb5726&o=', 'Muong Thanh Luxury Phu Quoc - khu phá»©c há»£p BÃ£i TrÆ°á»ng', true, 1),
    (16, 'https://images.unsplash.com/photo-1576013551627-0cc20b96c2a7?auto=format&fit=crop&w=1600&q=80', 'Há»“ bÆ¡i rá»™ng lá»›n cÃ¹ng tiá»‡n Ã­ch nghá»‰ dÆ°á»¡ng gia Ä‘Ã¬nh', false, 2),
    (16, 'https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1600&q=80', 'PhÃ²ng Deluxe táº§ng cao ban cÃ´ng hÆ°á»›ng nÃºi vÃ  biá»ƒn', false, 3),

    -- Hotel 17: Vinpearl Beachfront Nha Trang
    (17, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/416509809.webp?k=1bc0aa48bfee576f1482062f5a3f225e0bd6133bee92231efb69304cc74a8b0b&o=', 'Vinpearl Beachfront Nha Trang - máº·t biá»ƒn Ä‘Æ°á»ng Tráº§n PhÃº', true, 1),
    (17, 'https://images.unsplash.com/photo-1571003123894-1f0594d2b5d9?auto=format&fit=crop&w=1600&q=80', 'Há»“ bÆ¡i vÃ´ cá»±c nhÃ¬n tháº³ng ra vá»‹nh Nha Trang', false, 2),
    (17, 'https://images.unsplash.com/photo-1591088398332-8a7791972843?auto=format&fit=crop&w=1600&q=80', 'CÄƒn há»™ Studio 42m2 rá»™ng rÃ£i tiá»‡n nghi cho gia Ä‘Ã¬nh', false, 3),

    -- Hotel 18: Muong Thanh Luxury Nha Trang Hotel
    (18, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/935900196.webp?k=3ddf262627dffc653de3d14edc4131ba48f5b53b9754a784e9124c8df248c02f&o=', 'Muong Thanh Luxury Nha Trang - 60 Tráº§n PhÃº sÃ¡t biá»ƒn', true, 1),
    (18, 'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?auto=format&fit=crop&w=1600&q=80', 'Vá»‹ trÃ­ trung tÃ¢m chá»‰ cÃ¡ch bÃ£i biá»ƒn Nha Trang vÃ i bÆ°á»›c chÃ¢n', false, 2),
    (18, 'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1600&q=80', 'PhÃ²ng Deluxe hÆ°á»›ng thÃ nh phá»‘ vÃ  vá»‹nh biá»ƒn', false, 3);

-- 3. Seed Room Types (IDs 19..38, 2 per hotel)
INSERT INTO room_type (id, hotel_id, name, description, standard_occupancy, max_occupancy, base_price_per_night, image_url) VALUES
    -- Hotel 9: Novotel Ha Long Bay
    (19, 9,  'Standard Twin Room', 'PhÃ²ng 2 giÆ°á»ng Ä‘Æ¡n hiá»‡n Ä‘áº¡i, cÃ¡ch bÃ£i biá»ƒn BÃ£i ChÃ¡y 550m, miá»…n phÃ­ há»§y phÃ²ng linh hoáº¡t.', 2, 3, 1190000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/914492282.webp?k=2d4e69e99697299c4ed16f40cf7adebfd655b062260ba8dd3e55893d3ba92fb4&o='),
    (20, 9,  'Executive Bay View Suite', 'Suite ban cÃ´ng rá»™ng ngáº¯m toÃ n cáº£nh vá»‹nh Háº¡ Long, bao gá»“m buffet sÃ¡ng cao cáº¥p.', 2, 4, 2350000.00, 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 10: Hyatt Place Ha Long Bay
    (21, 10, 'King Room Bayview', 'PhÃ²ng giÆ°á»ng King tiÃªu chuáº©n Hyatt, cÃ³ sofa corner thÆ° giÃ£n vÃ  táº§m nhÃ¬n BÃ£i ChÃ¡y.', 2, 3, 1500000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/785983266.webp?k=021ad0d684db39b75a4c14ad1f07c29e827116b69c0a4a4d78b31b78e44b93c9&o='),
    (22, 10, 'Specialty Bay Suite', 'KhÃ´ng gian 68m2 tÃ¡ch biá»‡t phÃ²ng khÃ¡ch, lÃ½ tÆ°á»Ÿng cho gia Ä‘Ã¬nh hoáº·c cÃ´ng tÃ¡c dÃ i ngÃ y.', 2, 4, 2850000.00, 'https://images.unsplash.com/photo-1618773928121-c32242e63f39?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 11: Melia Vinpearl Hai Phong Rivera
    (23, 11, 'Deluxe Room Rivera', 'PhÃ²ng Deluxe 1 giÆ°á»ng Ä‘Ã´i hoáº·c 2 giÆ°á»ng Ä‘Æ¡n phong cÃ¡ch tÃ¢n cá»• Ä‘iá»ƒn, bao gá»“m Äƒn sÃ¡ng.', 2, 3, 1640000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/945753234.webp?k=623c8194cf860a2f059b5fc3946cc4e70b4b06867ab9d698335119e7d9f2ff02&o='),
    (24, 11, 'Executive Suite Imperial', 'Suite sang trá»ng nhÃ¬n ra khu Ä‘Ã´ thá»‹ ven sÃ´ng Vinhomes Imperia, bá»“n táº¯m Ä‘á»™c láº­p.', 2, 4, 3200000.00, 'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 12: Pullman Hai Phong Grand Hotel
    (25, 12, 'Superior Twin Room', 'PhÃ²ng Superior 2 giÆ°á»ng Ä‘Æ¡n chuáº©n Pullman ngay trung tÃ¢m Háº£i PhÃ²ng, cÃ¡ch trung tÃ¢m 800m.', 2, 3, 3090000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/944408944.webp?k=cc9575ad52a7afc8ae05374d48ab1ef8fe01c3fea0bd6bc2e565b1ea3be19f01&o='),
    (26, 12, 'Grand Executive Suite', 'Suite cao cáº¥p cÃ³ quyá»n sá»­ dá»¥ng Executive Lounge vÃ  táº§m nhÃ¬n bao quÃ¡t trung tÃ¢m thÃ nh phá»‘.', 2, 4, 5400000.00, 'https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 13: Cozy An Boutique Hotel Hoian
    (27, 13, 'Superior Balcony Room', 'PhÃ²ng boutique tinh táº¿ cÃ¡ch phá»‘ cá»• Há»™i An 1km, bao gá»“m bá»¯a sÃ¡ng vÃ  xe Ä‘áº¡p miá»…n phÃ­.', 2, 3, 1395000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/944231060.webp?k=a334fded350d3d129802cddbfc75a37352d00bf2395e8d06126669e46b39aafa&o='),
    (28, 13, 'Family Connecting Suite', 'PhÃ²ng gia Ä‘Ã¬nh rá»™ng 55m2 cho 4 khÃ¡ch, ban cÃ´ng nhÃ¬n ra há»“ bÆ¡i boutique yÃªn tÄ©nh.', 4, 5, 2450000.00, 'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 14: Shining Riverside Hoi An Resort & Spa
    (29, 14, 'Deluxe Greenfield View', 'PhÃ²ng Deluxe view cÃ¡nh Ä‘á»“ng xanh Cáº©m ChÃ¢u yÃªn bÃ¬nh, bao gá»“m bá»¯a sÃ¡ng tá»± chá»n.', 2, 3, 956000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/930098085.webp?k=e1f6253867b4905653f112f37011e78dc41f004ffd8c1d6a2f5f495434704b9b&o='),
    (30, 14, 'Riverside Pool Villa', 'PhÃ²ng nghá»‰ dÆ°á»¡ng ven sÃ´ng cÃ³ ban cÃ´ng lá»›n ngáº¯m hoÃ ng hÃ´n Há»™i An vÃ  Æ°u Ä‘Ã£i spa.', 2, 4, 1890000.00, 'https://images.unsplash.com/photo-1578683010236-d716f9a3f461?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 15: Sunset Beach Resort & Spa Phu Quoc
    (31, 15, 'Deluxe Triple Ocean Breeze', 'PhÃ²ng Deluxe rá»™ng vá»›i 1 giÆ°á»ng King & 2 giÆ°á»ng Ä‘Æ¡n, sÃ¡t biá»ƒn DÆ°Æ¡ng TÆ¡ PhÃº Quá»‘c.', 3, 4, 2885000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/885915314.webp?k=b293660b58bf68379d92907f39986c50e458a36757a8bf4bd8f99fda770220ca&o='),
    (32, 15, 'Sunset Oceanfront Suite', 'Suite trá»±c diá»‡n biá»ƒn ngáº¯m trá»n hoÃ ng hÃ´n Ä‘áº£o ngá»c, ban cÃ´ng riÃªng vÃ  bá»¯a sÃ¡ng cao cáº¥p.', 2, 4, 4650000.00, 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 16: Muong Thanh Luxury Phu Quoc Hotel
    (33, 16, 'Deluxe Twin High Floor', 'PhÃ²ng 2 giÆ°á»ng Ä‘Æ¡n táº§ng cao cÃ³ ban cÃ´ng hÆ°á»›ng nÃºi, bao gá»“m bá»¯a sÃ¡ng buffet.', 2, 3, 1950000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/211346048.webp?k=f2482acba6c05f8178e472c2deb2a2a1d6b0e3a3801bcce5bdce509a0fcb5726&o='),
    (34, 16, 'Executive Family Suite', 'CÄƒn Suite gia Ä‘Ã¬nh 70m2 gáº§n BÃ£i TrÆ°á»ng, Ä‘áº§y Ä‘á»§ tiá»‡n nghi nghá»‰ dÆ°á»¡ng 5 sao.', 4, 5, 3450000.00, 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 17: Vinpearl Beachfront Nha Trang
    (35, 17, 'Studio City View Twin', 'CÄƒn há»™ Studio 42m2 hai giÆ°á»ng Ä‘Æ¡n ngay máº·t biá»ƒn Tráº§n PhÃº, miá»…n phÃ­ há»§y linh hoáº¡t.', 2, 3, 1855000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/416509809.webp?k=1bc0aa48bfee576f1482062f5a3f225e0bd6133bee92231efb69304cc74a8b0b&o='),
    (36, 17, 'Grand 2-Bedroom Ocean Suite', 'CÄƒn há»™ 2 phÃ²ng ngá»§ hÆ°á»›ng trá»±c diá»‡n vá»‹nh Nha Trang, phÃ¹ há»£p gia Ä‘Ã¬nh hoáº·c nhÃ³m báº¡n.', 4, 6, 3950000.00, 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=1200&q=80'),

    -- Hotel 18: Muong Thanh Luxury Nha Trang Hotel
    (37, 18, 'Deluxe Double City View', 'PhÃ²ng 1 giÆ°á»ng King hÆ°á»›ng thÃ nh phá»‘, cÃ¡ch biá»ƒn Nha Trang 250m, bao gá»“m bá»¯a sÃ¡ng.', 2, 3, 1135000.00, 'https://cf.bstatic.com/xdata/images/hotel/max1024x768/935900196.webp?k=3ddf262627dffc653de3d14edc4131ba48f5b53b9754a784e9124c8df248c02f&o='),
    (38, 18, 'Ocean View Executive Suite', 'Suite hÆ°á»›ng biá»ƒn trá»±c diá»‡n Ä‘Æ°á»ng Tráº§n PhÃº, phÃ²ng khÃ¡ch rá»™ng vÃ  bá»“n táº¯m thÆ° giÃ£n.', 2, 4, 2490000.00, 'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1200&q=80')
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    standard_occupancy = EXCLUDED.standard_occupancy,
    max_occupancy = EXCLUDED.max_occupancy,
    base_price_per_night = EXCLUDED.base_price_per_night,
    image_url = EXCLUDED.image_url;

SELECT setval('room_type_id_seq', (SELECT MAX(id) FROM room_type));

-- 4. Link Amenities to ALL Room Types (1..38) so amenity filters work reliably
INSERT INTO room_type_amenity (room_type_id, amenity_id)
SELECT rt.id, a.id
FROM room_type rt
JOIN amenity a ON (
    a.name IN ('Wi-Fi Tá»‘c Ä‘á»™ cao', 'Buffet sÃ¡ng cao cáº¥p', 'Dá»‹ch vá»¥ phÃ²ng 24/7', 'BÃ£i Ä‘á»— xe miá»…n phÃ­')
    OR (a.name IN ('Há»“ bÆ¡i vÃ´ cá»±c', 'Spa & Massage trá»‹ liá»‡u', 'PhÃ²ng Gym & Yoga') AND rt.base_price_per_night >= 1100000)
    OR (a.name = 'BÃ£i biá»ƒn riÃªng' AND rt.hotel_id IN (1, 2, 6, 8, 9, 10, 15, 16, 17, 18))
    OR (a.name IN ('ÄÆ°a Ä‘Ã³n sÃ¢n bay', 'Bar & Lounge táº§ng thÆ°á»£ng') AND rt.base_price_per_night >= 2200000)
)
ON CONFLICT DO NOTHING;

-- 5. Seed Physical Rooms for new Room Types (19..38, 6 rooms each)
DO $$
DECLARE
    rt_id BIGINT;
    r_num INT;
BEGIN
    FOR rt_id IN 19..38 LOOP
        FOR r_num IN 101..106 LOOP
            INSERT INTO room (room_type_id, room_number, floor, status)
            VALUES (rt_id, (rt_id * 1000 + r_num)::varchar, (r_num / 100), 'AVAILABLE')
            ON CONFLICT DO NOTHING;
        END LOOP;
    END LOOP;
END
$$;

-- 6. Seed 90-day Room Availability Matrix for new Room Types (19..38)
DO $$
DECLARE
    rt_id BIGINT;
    total_r INT;
BEGIN
    FOR rt_id IN 19..38 LOOP
        SELECT count(*) INTO total_r FROM room WHERE room_type_id = rt_id;
        IF total_r > 0 THEN
            INSERT INTO room_availability (room_type_id, date, total_count, available_count)
            SELECT
                rt_id,
                d::date,
                total_r,
                total_r
            FROM generate_series(CURRENT_DATE, CURRENT_DATE + INTERVAL '90 days', INTERVAL '1 day') AS d
            ON CONFLICT (room_type_id, date) DO UPDATE
            SET total_count = EXCLUDED.total_count,
                available_count = EXCLUDED.available_count;
        END IF;
    END LOOP;
END
$$;
