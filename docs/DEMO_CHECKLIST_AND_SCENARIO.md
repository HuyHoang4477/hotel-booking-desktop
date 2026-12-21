# LuxHotel Desktop — Checklist Use Case 3 Portal & Kịch bản Demo Phối hợp

- **Tên ứng dụng:** LuxHotel Desktop (`hotel-booking-desktop`)
- **Cập nhật:** 2026-12-21
- **Mục đích:** Tài liệu rà soát nhanh toàn bộ Use Case của 3 vai trò (**Visitor/Guest**, **Staff**, **Admin**) và kịch bản trình diễn/kiểm thử phối hợp đồng bộ 3 luồng từ đầu đến cuối.

---

## 1. Tài khoản test chuẩn cho 3 Portal

| Portal / Vai trò | Email | Mật khẩu | Phạm vi |
|---|---|---|---|
| **Visitor / Guest** (`ROLE_GUEST`) | `guest.test@luxstay.vn` | `Test@123456` | Tìm phòng, đặt phòng, VNPay, hủy & hoàn tiền, đánh giá sau lưu trú, Trợ lý AI |
| **Staff / Lễ tân** (`ROLE_STAFF`) | `staff.test@luxstay.vn` | `Test@123456` | Khóa chặt trong khách sạn `#1` (*Vinpearl Resort & Spa Da Nang*), hiển thị badge khách sạn trên mọi trang Lễ tân |
| **Admin / Quản trị** (`ROLE_ADMIN`) | `admin.test@luxstay.vn` *(hoặc `admin@luxstay.local`)* | `Test@123456` | Toàn quyền quản trị chuỗi, gán Staff vào khách sạn, đối soát hoàn tiền, kiểm duyệt đánh giá + quyền lễ tân mọi khách sạn |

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
  - Sidebar bộ lọc sticky flex theo khung màn hình, lọc tiện nghi dạng chip `flex-wrap` giữ nguyên vị trí cuộn (`scroll: false`), lọc ngân sách Min/Max + 4 mức giá nhanh, sức chứa gia đình, sắp xếp 5 chế độ.
  - Xem thư viện ảnh HD (`1024×768`), điểm đánh giá trung bình & chi tiết đánh giá xác thực của khách đã lưu trú, và **Modal chi tiết phòng**.
- [x] **Giữ chỗ & Thanh toán VNPay** (`/book`, `/book/[id]/payment`):
  - `POST /api/bookings/hold` khóa Redis + pessimistic lock DB chống đặt trùng, trừ tồn phòng tức thì và tạo đơn `PENDING_PAYMENT` có hạn giữ chỗ.
  - Tạo URL thanh toán VNPay ký HMAC-SHA512 (múi giờ `Asia/Ho_Chi_Minh`); nhận IPN/Return chuyển `CONFIRMED` + gửi email xác nhận.
- [x] **Chính sách hủy phòng & Hoàn tiền tự động** (`/desktop/bookings`, `/book/[id]/payment`):
  - Xem báo giá phí hủy theo mốc thời gian (`GET /cancellation-quote`: hạn hủy miễn phí 24h trước giờ check-in, phí hủy trễ 20%, số tiền dự kiến hoàn VNPay, hạn hủy cuối).
  - Xác nhận hủy kèm `expectedFee` (chống lệch phí ngay thời điểm giao mốc), tự nhả tồn phòng và tự động xếp hàng gọi **VNPay Refund API** (`PENDING → PROCESSING → SUCCEEDED / REVIEW`), tự động polling trạng thái hoàn tiền.
- [x] **Đánh giá & Nhận xét sau lưu trú** (`/hotels/[id]`, `/desktop/bookings`, `/book/[id]/payment`):
  - Chỉ cho phép Guest chủ đơn đã hoàn tất **`CHECKED_OUT`** viết đánh giá (1 đánh giá / 1 booking, chống đánh giá trùng `409`).
  - Guest có thể chỉnh sửa/xóa đánh giá của chính mình; điểm trung bình & phân bố 1–5 sao tự động cập nhật trên thẻ khách sạn và trang chi tiết.
- [x] **Trợ lý AI LuxHotel** (`/desktop/assistant`): chat DeepSeek, Quick-Reply Chips khi thiếu thông tin, thanh ngữ cảnh đang nhớ, Smart Fallback khi hết phòng/vượt ngân sách, Page-Aware Copilot từ `/hotels/[id]`, so sánh 2–3 phòng và 1-click đặt phòng.

### 2.2. Staff Portal (`ROLE_STAFF` — khóa chặt theo `assignedHotelId`)
- [x] **Nhận diện khách sạn phụ trách**: hiển thị badge `🏨 <Tên khách sạn>` cố định ở góc trên phải trên tất cả 5 trang Lễ tân (Admin có dropdown chọn mọi khách sạn).
- [x] **Tổng quan lễ tân 14 ngày** (`/staff`): xem lưới tình trạng phòng trống/đã đặt theo từng hạng phòng trong 14 ngày tới và 10 đơn gần nhất của khách sạn mình.
- [x] **Danh sách đặt phòng** (`/staff/bookings`): xem & lọc đơn theo trạng thái; Backend khóa phạm vi chỉ trả đơn của khách sạn được phân công.
- [x] **Đặt phòng tại quầy — Walk-in** (`/staff/walk-in`): tạo đơn trực tiếp cho khách đến quầy không đặt trước → trừ tồn phòng tức thì và tạo đơn trạng thái `CONFIRMED`.
- [x] **Nhận / Trả phòng đồng bộ phòng vật lý** (`/staff/checkin`):
  - Tab **Check-in** (`CONFIRMED → CHECKED_IN`): tự động khóa và gán 1 phòng vật lý đang `AVAILABLE` (vd: `#1101`) vào booking, đồng thời chuyển trạng thái phòng sang **`OCCUPIED` (Có khách)**. Chặn check-in nếu không còn phòng vật lý trống.
  - Tab **Check-out** (`CHECKED_IN → CHECKED_OUT`): hiển thị số phòng đã gán (`#1101`); khi xác nhận trả phòng, tự động chuyển phòng vật lý từ `OCCUPIED` sang **`CLEANING` (Dọn phòng)** và mở quyền viết đánh giá cho khách.
- [x] **Trạng thái phòng vật lý** (`/staff/rooms`): phản ánh tức thì phòng vừa có khách (`Có khách`) / vừa trả (`Dọn phòng`); lễ tân đổi sang **Trống (`AVAILABLE`)** sau khi buồng phòng dọn xong để đón khách tiếp theo.
- [x] **Phản hồi đánh giá khách hàng** (`/hotels/[id]`): Staff có thể phản hồi đánh giá thuộc đúng khách sạn mình phụ trách (chặn phản hồi khách sạn khác và chặn xóa đánh giá).
- [x] **AI Lễ tân** (`/desktop/assistant` → tab *Lễ tân*): bấm **✦ Tóm tắt & cảnh báo** để xem lượt nhận/trả/đang ở trong ngày và cảnh báo đơn `PENDING_PAYMENT` sắp check-in.

### 2.3. Admin Portal (`ROLE_ADMIN` — toàn chuỗi)
- [x] **Dashboard tổng quan** (`/admin`): 8 thẻ KPI thời gian thực (booking hôm nay/tổng, confirmed/pending hôm nay, doanh thu hôm nay/tháng, tổng khách sạn/phòng/người dùng) và danh sách khách sạn.
- [x] **Quản lý Khách sạn & Ảnh** (`/admin/hotels`): CRUD khách sạn, upload ảnh nhị phân hoặc gắn ảnh URL, đặt ảnh bìa, tạm đóng/mở hoạt động.
- [x] **Quản lý Loại phòng & Phòng** (`/admin/room-types`, `/admin/rooms`): cấu hình giá cơ sở/đêm, sức chứa tiêu chuẩn/tối đa, tiện nghi, quản lý số phòng vật lý.
- [x] **Quản lý Người dùng & Phân công Staff** (`/admin/users`): tạo tài khoản `ROLE_STAFF` gắn khách sạn, khóa/mở khóa tài khoản, gán hoặc đổi **KS phụ trách** trực tiếp trên bảng.
- [x] **Giám sát Đặt phòng toàn chuỗi** (`/admin/bookings`): xem, lọc và xử lý đơn đặt phòng trên toàn bộ khách sạn.
- [x] **Quản lý Thanh toán & Hoàn tiền VNPay** (`/admin/payments`): lọc theo trạng thái hoàn tiền (`Tất cả`, `Cần đối soát`, `Đang hoàn tiền`, `Đã hoàn tiền`), xem log lỗi, bấm **Thử hoàn lại** (`POST /refund-retry`) hoặc **Đối soát thủ công** (`PUT /refund-reconciliation`).
- [x] **Quản lý Đánh giá toàn chuỗi** (`/admin/reviews`): lọc theo khách sạn, phản hồi đánh giá và kiểm duyệt xóa đánh giá vi phạm.
- [x] **Báo cáo & AI Executive Brief** (`/admin/reports`, `/desktop/assistant` → tab *Báo cáo*): báo cáo công suất theo tháng/quý/năm, báo cáo doanh thu (`collected / refunded / net`), cảnh báo tự động từ AI và in/xuất PDF qua Electron.

---

## 3. Sơ đồ phối hợp đồng bộ 3 Portal (Guest ↔ Staff ↔ Admin)

```mermaid
sequenceDiagram
    actor G as Visitor / Guest
    participant S as Hệ thống LuxHotel (Backend + DB + VNPay)
    actor T as Staff (Lễ tân KS #1)
    actor A as Admin (Toàn chuỗi)

    Note over A,S: BƯỚC 0 — Thiết lập & Phân công (Admin)
    A->>S: Quản lý KS, hạng phòng, phòng vật lý (#1101..#1106)
    A->>S: Gán Staff vào KS #1 (/admin/users)

    Note over G,S: BƯỚC 1 — Đặt phòng & Thanh toán VNPay (Guest)
    G->>S: Tìm phòng (/search) → Giữ chỗ (/book) → PENDING_PAYMENT (trừ tồn phòng)
    G->>S: Thanh toán VNPay Sandbox (thẻ NCB test) → Return/IPN xác thực → CONFIRMED
    S-->>A: Cập nhật tức thì KPI Dashboard (/admin) & Giao dịch (/admin/payments)
    S-->>T: Đơn CONFIRMED hiện ngay trên /staff, /staff/bookings, /staff/checkin

    Note over T,S: BƯỚC 2 — Vận hành Nhận / Trả phòng đồng bộ phòng vật lý (Staff)
    T->>S: Xác nhận Check-in (/staff/checkin) → CHECKED_IN
    S-->>T: Tự gán phòng #1101 → Phòng #1101 chuyển OCCUPIED (Có khách) trên /staff/rooms
    T->>S: Xác nhận Check-out (/staff/checkin) → CHECKED_OUT
    S-->>T: Phòng #1101 tự chuyển CLEANING (Dọn phòng) → Buồng phòng dọn xong → AVAILABLE (Trống)

    Note over G,A: BƯỚC 3 — Đánh giá xác thực & Phản hồi (Guest ↔ Staff ↔ Admin)
    G->>S: Viết đánh giá 5★ cho đơn CHECKED_OUT (/hotels/1 hoặc /desktop/bookings)
    S-->>G: Tự cập nhật điểm trung bình & số lượt đánh giá trên /hotels và /hotels/1
    T->>S: Staff KS #1 gửi phản hồi cho khách (/hotels/1)
    A->>S: Admin giám sát / phản hồi / kiểm duyệt trên /admin/reviews

    Note over G,A: BƯỚC 4 — Hủy phòng & Hoàn tiền VNPay (Guest ↔ Admin)
    G->>S: Đặt & thanh toán đơn 2 → Xem báo giá hủy (/cancellation-quote) → Hủy đơn
    S-->>G: Nhả tồn phòng + Tự xếp hàng hoàn tiền VNPay (PENDING → SUCCEEDED / REVIEW)
    A->>S: Theo dõi, Thử hoàn lại hoặc Đối soát thủ công (/admin/payments) & xem Doanh thu ròng (/admin/reports)
```

---

## 4. Kịch bản Demo đồng bộ từng bước (6 phút)

### Bước 0: Admin thiết lập & phân công (1 phút — `admin.test@luxstay.vn`)
1. Mở **`/admin`**: giới thiệu 8 KPI toàn chuỗi (18 khách sạn, phòng vật lý, doanh thu).
2. Mở **`/admin/users`**: chỉ rõ tài khoản `staff.test@luxstay.vn` đang được gán vào **KS phụ trách** = *Vinpearl Resort & Spa Da Nang* (có thể đổi ngay bằng dropdown).

### Bước 1: Guest tìm phòng, giữ chỗ & thanh toán VNPay Sandbox (1.5 phút — `guest.test@luxstay.vn`)
1. Mở **`/search`**: lọc theo điểm đến (`da nang`), ngân sách và bấm chọn chip **Tiện nghi nổi bật** (sidebar gọn trong khung, không nhảy trang).
2. Chọn hạng phòng *Deluxe Ocean View* (KS #1) → bấm **Giữ chỗ** → đơn chuyển **`PENDING_PAYMENT`** (tồn phòng giảm 1).
3. Bấm **Thanh toán qua VNPay** → chọn **Thẻ nội địa → NCB** → nhập thẻ test `9704198526191432198` / `NGUYEN VAN A` / `07/15` / OTP `123456` → đơn tự xác nhận **`CONFIRMED`**.

### Bước 2: Staff nhận phòng, đồng bộ phòng vật lý & trả phòng (1.5 phút — `staff.test@luxstay.vn`)
1. Đăng nhập Staff → thấy badge **`🏨 Vinpearl Resort & Spa Da Nang`** ở góc trên phải mọi trang Lễ tân.
2. Vào **`/staff/checkin`** → tab **Check-in** → bấm **Xác nhận Check-in** trên đơn vừa đặt → hệ thống tự gán **`Phòng đã gán: #1101`**.
3. Chuyển sang **`/staff/rooms`**: thấy ngay phòng **`#1101`** đã tự động chuyển sang **`Có khách` (`OCCUPIED`)**.
4. Quay lại **`/staff/checkin`** → tab **Check-out** → bấm **Xác nhận Check-out** → đơn chuyển **`CHECKED_OUT`**.
5. Mở lại **`/staff/rooms`**: thấy phòng **`#1101`** tự động chuyển sang **`Dọn phòng` (`CLEANING`)** → lễ tân đổi lại về **`Trống` (`AVAILABLE`)** sau khi dọn xong.

### Bước 3: Guest đánh giá xác thực ↔ Staff phản hồi ↔ Admin kiểm duyệt (1 phút)
1. Quay lại Guest → mở **`/hotels/1`** (hoặc **`/desktop/bookings`**) → thấy khung **"Bạn đã hoàn tất kỳ nghỉ tại Vinpearl Resort & Spa Da Nang! → ★ Viết đánh giá"** → gửi đánh giá 5 sao + nhận xét.
2. F5 **`/hotels`** và **`/hotels/1`**: thấy badge **`★ 5.0 (1 đánh giá)`** và biểu đồ phân bố sao cập nhật tức thì.
3. Staff (hoặc Admin ở **`/admin/reviews`**) bấm **Phản hồi** để cảm ơn khách → phản hồi hiển thị ngay dưới đánh giá của khách.

### Bước 4: Chính sách hủy phòng, Hoàn tiền VNPay & Báo cáo Admin (1 phút)
1. Guest đặt nhanh 1 đơn khác, thanh toán VNPay (`CONFIRMED`) → vào **`/desktop/bookings`** (hoặc **`/book/[id]/payment`**) → bấm **Hủy đặt phòng**: khung xác nhận hiển thị rõ *Hạn hủy miễn phí*, *Phí hủy hiện tại*, *Dự kiến hoàn tiền VNPay* → bấm **Xác nhận hủy**.
2. Mở **`/admin/payments`**: lọc tab **Đang hoàn tiền / Cần đối soát**, kiểm tra trạng thái hoàn tiền VNPay, demo nút **Thử hoàn lại** hoặc **Đối soát thủ công**.
3. Mở **`/admin/reports`** (hoặc **`/desktop/assistant` → tab Báo cáo**): xem báo cáo công suất & doanh thu ròng (`collected - refunded = net`) và bấm **Lưu PDF**.

---

## 5. Lưu ý nhanh trước khi chạy Demo
1. Bật Docker Desktop và khởi động **toàn bộ stack** (gồm cả `backend` lẫn `ai-service`):
   ```powershell
   docker compose up -d
   ```
2. Đảm bảo `.env` có đủ cấu hình VNPay Sandbox (kèm `VNPAY_CONFIRM_ON_RETURN=true` khi demo local), Gmail SMTP và DeepSeek API key.
3. Khởi động Frontend / Desktop app (`npm run dev` trong `frontend/` hoặc `npm run app:dev` ở thư mục gốc).
