# LuxHotel Desktop — Checklist Use Case 3 Portal & Kịch bản Demo Phối hợp

- **Tên ứng dụng:** LuxHotel Desktop (`hotel-booking-desktop`)
- **Cập nhật:** 2026-12-20
- **Mục đích:** Tài liệu rà soát nhanh toàn bộ Use Case của 3 vai trò (**Visitor/Guest**, **Staff**, **Admin**) và kịch bản trình diễn/kiểm thử phối hợp 3 luồng từ đầu đến cuối.

---

## 1. Tài khoản test chuẩn cho 3 Portal

| Portal / Vai trò | Email | Mật khẩu | Phạm vi |
|---|---|---|---|
| **Visitor / Guest** (`ROLE_GUEST`) | `guest.test@luxstay.vn` | `Test@123456` | Tìm phòng, đặt phòng, VNPay, quản lý đơn, Trợ lý AI |
| **Staff / Lễ tân** (`ROLE_STAFF`) | `staff.test@luxstay.vn` | `Test@123456` | Khóa chặt trong khách sạn `#1` (*Vinpearl Resort & Spa Da Nang*) |
| **Admin / Quản trị** (`ROLE_ADMIN`) | `admin.test@luxstay.vn` *(hoặc `binhsuper29@gmail.com`)* | `Test@123456` | Toàn quyền quản trị chuỗi + quyền lễ tân mọi khách sạn |

### Thẻ test thanh toán VNPay Sandbox (miễn phí, không trừ tiền thật)

Khi mở cổng VNPay Sandbox (`https://sandbox.vnpayment.vn`), chọn **Thẻ nội địa và tài khoản ngân hàng → NCB**, sau đó nhập:

| Trường thông tin | Giá trị test |
|---|---|
| **Ngân hàng** | `NCB` |
| **Số thẻ** | `9704198526191432198` |
| **Tên chủ thẻ** | `NGUYEN VAN A` |
| **Ngày phát hành** | `07/15` |
| **Mã OTP** | `123456` |

> Lưu ý: Khi chạy demo ở `localhost`, bật `VNPAY_CONFIRM_ON_RETURN=true` trong `.env` để hệ thống xác nhận đơn sang `CONFIRMED` ngay khi VNPay redirect về `/api/payments/vnpay/return`. Số tiền tối thiểu của VNPay là `5.000 VND`.

---

## 2. Checklist rà soát Use Case & Module theo từng Portal

### 2.1. Visitor / Guest Portal (`ROLE_GUEST`)
- [x] **Đăng ký & Xác thực OTP** (`/register`, `/verify-otp`): đăng ký tài khoản, gửi OTP 6 số qua Gmail SMTP, giới hạn cooldown & số lần nhập sai bằng Redis Lua.
- [x] **Đăng nhập, Quên & Đổi mật khẩu, Hồ sơ** (`/login`, `/forgot-password`, `/reset-password`, `/desktop/profile`): lưu JWT trong HttpOnly cookie, tự thu hồi token cũ khi đổi mật khẩu (`password_changed_at`).
- [x] **Khám phá & Tìm phòng** (`/`, `/hotels`, `/hotels/[id]`, `/search`):
  - Autocomplete địa điểm hỗ trợ tiếng Việt có dấu, không dấu, viết liền và bí danh tỉnh/thành (*Hạ Long / halong / Quảng Ninh*, *Hải Phòng*, *Hội An*, *Phú Quốc*, *Nha Trang*, *Đà Nẵng*, *Hà Nội*, *TP.HCM / Sài Gòn*...).
  - Lọc đa tiêu chí: ngân sách Min/Max + 4 mức giá nhanh, tiện nghi, sức chứa gia đình, sắp xếp 5 chế độ, active filter pills có nút `×` và gợi ý mở rộng khi 0 kết quả.
  - Xem thư viện ảnh HD (`1024×768`) và bấm vào ảnh phòng để mở **Modal chi tiết phòng**.
- [x] **Giữ chỗ & Thanh toán VNPay** (`/book`, `/book/[id]/payment`):
  - `POST /api/bookings/hold` khóa Redis + pessimistic lock DB chống đặt trùng, tạo đơn `PENDING_PAYMENT` có hạn giữ chỗ 15 phút.
  - Tạo URL thanh toán VNPay ký HMAC-SHA512 (múi giờ `Asia/Ho_Chi_Minh`); nhận IPN chuyển `CONFIRMED` + gửi email xác nhận.
- [x] **Quản lý đơn đặt phòng** (`/desktop/bookings`): xem báo giá phí hủy, đổi ngày lưu trú (trước hạn 24h), hủy đơn tự nhả tồn phòng.
- [x] **Trợ lý AI LuxHotel** (`/desktop/assistant`): chat DeepSeek, Quick-Reply Chips khi thiếu thông tin, thanh ngữ cảnh đang nhớ, Smart Fallback khi hết phòng/vượt ngân sách, Page-Aware Copilot từ `/hotels/[id]`, so sánh 2–3 phòng và 1-click đặt phòng.

### 2.2. Staff Portal (`ROLE_STAFF` — khóa chặt theo `assignedHotelId`)
- [x] **Tổng quan lễ tân 14 ngày** (`/staff`): xem lưới tình trạng phòng trống/đã đặt theo từng hạng phòng trong 14 ngày tới và 10 đơn gần nhất của khách sạn mình.
- [x] **Danh sách đặt phòng** (`/staff/bookings`): xem & lọc đơn theo trạng thái (`PENDING_PAYMENT`, `CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT`, `CANCELLED`, `EXPIRED`); Backend khóa phạm vi chỉ trả đơn của khách sạn được phân công.
- [x] **Đặt phòng tại quầy — Walk-in** (`/staff/walk-in`): tạo đơn trực tiếp cho khách đến quầy không đặt trước → trừ tồn phòng tức thì và tạo đơn trạng thái `CONFIRMED`.
- [x] **Nhận / Trả phòng** (`/staff/checkin`):
  - Tab **Check-in**: xác nhận nhận phòng (`CONFIRMED → CHECKED_IN`).
  - Tab **Check-out**: xác nhận trả phòng (`CHECKED_IN → CHECKED_OUT`).
- [x] **Trạng thái phòng vật lý** (`/staff/rooms`): cập nhật trạng thái từng phòng (*Trống / Có khách / Dọn phòng / Bảo trì*) → tự đồng bộ công suất tồn phòng.
- [x] **AI Lễ tân** (`/desktop/assistant` → tab *Lễ tân*): bấm **✦ Tóm tắt & cảnh báo** để xem số lượt nhận/trả/đang ở trong ngày và cảnh báo đơn `PENDING_PAYMENT` sắp check-in.

### 2.3. Admin Portal (`ROLE_ADMIN` — toàn chuỗi)
- [x] **Dashboard tổng quan** (`/admin`): 8 thẻ KPI thời gian thực (booking hôm nay/tổng, confirmed/pending hôm nay, doanh thu hôm nay/tháng, tổng khách sạn/phòng/người dùng) và danh sách khách sạn.
- [x] **Quản lý Khách sạn & Ảnh** (`/admin/hotels`): CRUD khách sạn, upload ảnh nhị phân hoặc gắn ảnh URL, đặt ảnh bìa, tạm đóng/mở hoạt động.
- [x] **Quản lý Loại phòng & Phòng** (`/admin/room-types`, `/admin/rooms`): cấu hình giá cơ sở/đêm, sức chứa tiêu chuẩn/tối đa, tiện nghi, quản lý số phòng vật lý.
- [x] **Quản lý Người dùng & Phân công Staff** (`/admin/users`): tạo tài khoản `ROLE_STAFF`, khóa/mở khóa tài khoản, gán hoặc đổi khách sạn phụ trách cho Staff.
- [x] **Giám sát Đặt phòng toàn chuỗi** (`/admin/bookings`): xem, lọc và xử lý đơn đặt phòng trên toàn bộ khách sạn.
- [x] **Quản lý Thanh toán & Đối soát hoàn tiền** (`/admin/payments`): theo dõi giao dịch VNPay, log callback và xác nhận đối soát hoàn tiền (`refund-reconciliation`) cho các đơn hủy hợp lệ.
- [x] **Báo cáo & AI Executive Brief** (`/admin/reports`, `/desktop/assistant` → tab *Báo cáo*): báo cáo công suất theo tháng/quý/năm, so sánh 2 kỳ, báo cáo doanh thu, cảnh báo tự động từ AI (công suất `< 40%`, `≥ 85%`, biến động `±5 điểm %`) và in/xuất PDF qua Electron.

---

## 3. Sơ đồ phối hợp 3 luồng (Visitor ↔ Admin ↔ Staff)

```mermaid
sequenceDiagram
    actor G as Visitor / Guest
    participant S as Hệ thống LuxHotel
    actor A as Admin
    actor T as Staff (Lễ tân)

    Note over A,S: BƯỚC 0 — Thiết lập nguồn cung & phân công (Admin)
    A->>S: Quản lý khách sạn, hạng phòng, giá, phòng vật lý (/admin/hotels, /rooms)
    A->>S: Tạo tài khoản Staff & gán vào khách sạn #1 (/admin/users)

    Note over G,S: BƯỚC 1 — Khách tìm & đặt phòng (Visitor)
    G->>S: Tìm phòng theo địa điểm/ngày/giá hoặc chat Trợ lý AI (/search, /desktop/assistant)
    G->>S: Giữ chỗ (/book) → PENDING_PAYMENT (khóa Redis + trừ tồn phòng, hạn 15 phút)
    G->>S: Thanh toán VNPay → IPN xác nhận → CONFIRMED (+ gửi email xác nhận)

    Note over A,S: BƯỚC 2 — Admin giám sát & đối soát
    S-->>A: Cập nhật tức thì KPI Dashboard (/admin) & Báo cáo (/admin/reports)
    A->>S: Kiểm tra giao dịch VNPay (/admin/payments); đối soát hoàn tiền nếu có đơn hủy

    Note over T,S: BƯỚC 3 — Staff đón nhận & vận hành tại khách sạn #1
    S-->>T: Đơn CONFIRMED tự hiện trên /staff, /staff/bookings, /staff/checkin & AI Lễ tân
    T->>S: Khách đến → Xác nhận Check-in (/staff/checkin) → CHECKED_IN
    T->>S: (Khách vãng lai) Tạo đơn tại quầy (/staff/walk-in) → CONFIRMED → Check-in
    T->>S: Khách trả phòng → Xác nhận Check-out → CHECKED_OUT → Dọn phòng → Trống (/staff/rooms)
```

---

## 4. Kịch bản Demo từng bước (Cô đọng, thực tế)

### Bước 0: Admin thiết lập (1 phút — `admin.test@luxstay.vn`)
1. Mở **`/admin`**: giới thiệu 8 KPI toàn chuỗi (18 khách sạn, 228 phòng vật lý, doanh thu).
2. Mở **`/admin/users`**: chỉ rõ tài khoản `staff.test@luxstay.vn` đã được Admin gán cố định vào khách sạn `#1` (*Vinpearl Resort & Spa Da Nang*).

### Bước 1: Khách tìm & đặt phòng (2 phút — `guest.test@luxstay.vn`)
1. Mở **`/`** hoặc **`/search`**: gõ không dấu `da nang` (hoặc `halong`), lọc ngân sách + tiện nghi, mở chi tiết khách sạn và bấm vào ảnh phòng xem **Modal chi tiết phòng HD**.
2. *(Hoặc mở `/desktop/assistant`)*: chat *"Tìm phòng ở Đà Nẵng cho 2 người cuối tuần này"* → bấm chip chọn nhanh → bấm **"Chọn phòng →"**.
3. Tại **`/book`**: xác nhận giữ chỗ → đơn chuyển **`PENDING_PAYMENT`** (tồn phòng bị trừ ngay, đồng hồ đếm ngược 15 phút; nếu hết giờ scheduler tự nhả phòng về `EXPIRED`).
4. Bấm thanh toán **VNPay Sandbox** → thanh toán thành công → đơn chuyển **`CONFIRMED`** và gửi email xác nhận.

### Bước 2: Staff đón nhận & phục vụ (2 phút — `staff.test@luxstay.vn`)
1. Đăng nhập Staff → vào **`/staff`**: thấy ngay lịch phòng 14 ngày của khách sạn `#1` đã giảm số phòng trống và đơn mới xuất hiện trong danh sách (Staff không thể xem dữ liệu khách sạn khác).
2. Vào **`/desktop/assistant` → tab Lễ tân**: bấm **✦ Tóm tắt & cảnh báo** để xem nhanh lượt nhận/trả và đơn chờ thanh toán.
3. Vào **`/staff/checkin`**:
   - Bấm **Xác nhận Check-in** → đơn chuyển **`CHECKED_IN`**.
   - Chuyển tab **Check-out** → bấm **Xác nhận Check-out** → đơn chuyển **`CHECKED_OUT`**.
4. Vào **`/staff/rooms`**: đổi phòng vừa trả sang **Dọn phòng** → **Trống**.
5. *(Tùy chọn)* Vào **`/staff/walk-in`**: tạo nhanh 1 đơn khách vãng lai tại quầy.

### Bước 3: Admin giám sát, đối soát & phân tích (1 phút — `admin.test@luxstay.vn`)
1. Vào **`/admin`** và **`/admin/bookings`**: xác nhận trạng thái đơn & doanh thu đã cập nhật đồng bộ.
2. Vào **`/admin/payments`**: xem giao dịch VNPay; nếu demo thêm luồng khách hủy đơn trên `/desktop/bookings`, Admin thực hiện **Đối soát hoàn tiền** tại đây.
3. Vào **`/desktop/assistant` → tab Báo cáo**: chạy báo cáo công suất/doanh thu có **AI Executive Insights** và bấm **Lưu PDF** trên thanh công cụ Desktop.

---

## 5. Lưu ý nhanh trước khi chạy Demo
1. Bật Docker Desktop và khởi động hạ tầng (nạp `.env` mới nhất có Gmail + VNPay Sandbox + DeepSeek):
   ```powershell
   docker compose up -d
   ```
2. Khởi động Frontend / Desktop app (`npm run dev` trong `frontend/` hoặc `npm run app:dev` ở thư mục gốc).
3. Đảm bảo đã merge nhánh **`fix/middleware-origin-import`** vào `staging`/`main` để có đầy đủ các bản sửa lỗi và tính năng mới nhất.
