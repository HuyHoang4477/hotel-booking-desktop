# LuxStay Desktop — Đặc tả kỹ thuật hệ thống (Software Specification)

- **Tên dự án:** LuxStay Desktop (`hotel-booking-desktop`)
- **Phiên bản:** `0.1.1`
- **Cập nhật lần cuối:** 2026-12-07
- **Phạm vi:** Tài liệu đặc tả toàn bộ kiến trúc, cơ sở dữ liệu, API, bảo mật, AI Assistant Copilot, giao diện Desktop/Next.js, hạ tầng Docker và quy trình kiểm thử/CI-CD dựa trên mã nguồn thực tế của dự án.

---

## 1. Tổng quan & Mục tiêu sản phẩm

**LuxStay Desktop** là hệ thống đặt phòng và vận hành chuỗi khách sạn đa vai trò, đóng gói dưới dạng ứng dụng Desktop Windows (Electron + Next.js App Router) kết nối tới hệ thống Backend (Spring Boot + PostgreSQL + Redis) và dịch vụ Trợ lý AI (Python + LLM).

### Đối tượng người dùng & Vai trò (RBAC)
| Vai trò | Mã quyền | Phạm vi chức năng chính |
|---|---|---|
| **Khách hàng (Guest)** | `ROLE_GUEST` | Tìm phòng trống theo ngày/địa điểm/tiện nghi, xem chi tiết khách sạn, giữ chỗ & đặt phòng, thanh toán VNPay, hủy/đổi ngày đặt phòng, quản lý hồ sơ, dùng Trợ lý AI tìm & so sánh phòng. |
| **Nhân viên lễ tân (Staff)** | `ROLE_STAFF` | Vận hành giới hạn trong **khách sạn được phân công** (`assignedHotelId`): xem đơn đặt phòng, check-in, check-out, tạo đơn khách vãng lai (walk-in), cập nhật trạng thái phòng, dùng Trợ lý AI lễ tân. |
| **Quản trị viên (Admin)** | `ROLE_ADMIN` | Toàn quyền quản trị hệ thống: CRUD khách sạn, ảnh khách sạn, loại phòng, phòng; quản lý tài khoản (tạo Staff, khóa/mở khóa, gán khách sạn); đối soát thanh toán/hoàn tiền; xem dashboard, báo cáo công suất & doanh thu; dùng Trợ lý AI phân tích báo cáo. |

---

## 2. Kiến trúc tổng thể (System Architecture)

```mermaid
flowchart LR
    subgraph Desktop["Desktop Client (Windows)"]
        EL["Electron 45 Shell\n(preload IPC, HttpOnly cookies,\nPDF/Print, Auto-update)"]
        FE["Next.js 15 App Router\n(UI + BFF /api/auth, /api/backend, /api/ai)"]
        EL --> FE
    end

    subgraph Docker["Docker Compose Stack (hotel-booking)"]
        BE["Spring Boot 3.5 / Java 25\n(hotel-app :8080)"]
        AI["Python 3.12 AI Service\n(hotel-ai :8091, shared netns)"]
        PG[("PostgreSQL 16\n(hotel-postgres :5432)")]
        RD[("Redis 7\n(hotel-redis :6379)")]
        BE --> PG
        BE --> RD
        AI -->|"localhost:8080\n(verify session & live data)"| BE
    end

    subgraph External["External Services"]
        VNP["VNPay Gateway\n(HMAC-SHA512, IPN/Return/Refund)"]
        SMTP["Gmail SMTP\n(OTP & Booking Emails)"]
        ZALO["Zalo ZNS\n(Optional)"]
        LLM["DeepSeek / OpenAI-compatible LLM\n(deepseek-chat)"]
    end

    FE -->|"REST + Bearer JWT\n(from HttpOnly cookie)"| BE
    FE -->|"Bearer AI_SERVICE_TOKEN\n+ x-hotel-access-token"| AI
    BE --> VNP
    BE --> SMTP
    BE --> ZALO
    AI --> LLM
```

### Nguyên tắc kiến trúc cốt lõi
- **BFF (Backend-for-Frontend) bảo mật cookie:** Frontend Next.js lưu `access_token` và `refresh_token` trong **HttpOnly cookie** (`hbs_access_token`, `hbs_refresh_token`), tự động đính kèm `Authorization: Bearer` khi proxy sang Backend và tự refresh phiên khi hết hạn.
- **Tách biệt AI Service:** Dịch vụ AI (`ai-service`) viết thuần Python 3.12 stdlib (không phụ thuộc framework nặng), mọi số liệu phòng/giá/đơn/báo cáo đều truy vấn trực tiếp từ Backend theo đúng quyền JWT của người dùng — **không tự bịa giá hoặc dữ liệu**.
- **Chống đặt trùng (Concurrency-safe):** Kết hợp khóa phân tán **Redis** (`RoomLockService`) + **Pessimistic Write Lock** trên PostgreSQL (`room_availability`, `booking`) + Scheduler tự giải phóng phòng khi hết hạn giữ chỗ.

---

## 3. Ngăn xếp công nghệ (Tech Stack)

| Thành phần | Công nghệ & Phiên bản | Ghi chú |
|---|---|---|
| **Backend** | Java 25, Spring Boot `3.5.16`, Spring Security, Spring Data JPA, Spring Mail, Thymeleaf, Actuator, Lombok | Build bằng Maven (`backend/pom.xml`) |
| **Cơ sở dữ liệu** | PostgreSQL 16, Flyway (`V1` → `V13`) | Migration tự động khi khởi động |
| **Cache & Locking** | Redis 7 (Alpine) | OTP atomic Lua script, login lockout, room lock, token revocation |
| **Frontend** | Next.js `15.5.29` (App Router), React `19.2.9`, TypeScript `5.9.3`, Tailwind CSS `3.4.19` | Font `@fontsource/noto-sans`, `@fontsource/noto-serif` |
| **Desktop Shell** | Electron `45.3.3`, `electron-builder` `26.18.0`, `electron-updater` `6.8.11` | Đóng gói Windows NSIS x64 (`LuxStay-Desktop-Setup-0.1.1.exe`) |
| **AI Service** | Python `3.12` (stdlib `http.server`, `urllib`, `concurrent.futures`) | Hỗ trợ DeepSeek / OpenAI-compatible API; chạy structured mode không cần LLM |
| **Kiểm thử** | JUnit 5, Testcontainers `1.20.2`, Node `node:test`, Python `unittest`, Playwright `1.65.2` | CI tự động qua GitHub Actions |

---

## 4. Phân quyền, Xác thực & Bảo mật

### 4.1. Luồng xác thực (Auth)
- **Đăng ký & OTP:** Sinh mã OTP 6 chữ số bằng `SecureRandom`, lưu Redis có TTL; cooldown gửi lại và giới hạn số lần nhập sai thực thi **nguyên tử (atomic) bằng Redis Lua script** (`OtpService`).
- **Đăng nhập & Khóa brute-force:** `LoginAttemptService` giới hạn số lần nhập sai mật khẩu và tạm khóa tài khoản.
- **JWT & Thu hồi token:**
  - Dùng `jjwt 0.12.6`, kiểm tra độ mạnh `JWT_SECRET` lúc khởi động (`JwtSecretValidator`).
  - Mỗi user có cột `password_changed_at` (migration `V11`): đổi/đặt lại mật khẩu tự động vô hiệu hóa toàn bộ token cũ.
  - `CustomUserDetailsService` tải eager `role` và `assignedHotel` tránh lỗi lazy loading.
- **Bootstrap Admin:** Hỗ trợ tự tạo tài khoản quản trị đầu tiên thông qua biến môi trường `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_FULL_NAME`.

### 4.2. Bảo vệ tầng Frontend & Electron
- **Middleware (`frontend/src/middleware.ts`):**
  - Chặn mọi request không có header `x-desktop-secret` khớp `DESKTOP_SECRET` khi chạy trong chế độ `DESKTOP_RUNTIME=1`.
  - Kiểm tra `isSameOrigin(request)` cho toàn bộ request thay đổi dữ liệu (`POST/PUT/PATCH/DELETE`) tới `/api/*` (hỗ trợ cả HTTP local và HTTPS qua `x-forwarded-proto`/`x-forwarded-host`).
  - Bảo vệ các route `/admin`, `/staff`, `/desktop/profile`, `/book` theo vai trò trong JWT; layout server của `/admin` và `/staff` xác thực lại phiên trực tiếp với Backend.
- **Backend Proxy (`frontend/src/app/api/backend/[...path]/route.ts`):**
  - Chỉ cho phép danh sách prefix hợp lệ (`ALLOWED_PREFIXES`: `auth`, `hotels`, `room-types`, `rooms`, `availability`, `bookings`, `payments`, `admin`, `reports`).
  - Chống path traversal (`..`, `\`, `\0`), giới hạn dung lượng body (1 MB JSON, 3 MB multipart upload), `redirect: "error"`, timeout 12 giây.
- **Electron Security (`electron/policy.cjs`, `electron/preload.cjs`):**
  - `contextIsolation: true`, không cấp Node integration cho renderer, chỉ mở 6 hàm IPC an toàn qua `window.desktop`.
  - Chỉ cho phép mở URL thanh toán VNPay hợp lệ (`openPayment`), chặn protocol thực thi và hostname giả mạo.

---

## 5. Mô hình dữ liệu (Database Schema — Flyway `V1`–`V13`)

### 5.1. Danh sách bảng chính
| Nhóm | Bảng | Vai trò chính |
|---|---|---|
| **Người dùng** | `role`, `app_user` | Lưu 3 vai trò (`ROLE_GUEST`, `ROLE_STAFF`, `ROLE_ADMIN`), thông tin user, trạng thái (`ACTIVE`/`LOCKED`/`PENDING`), `assigned_hotel_id`, `password_changed_at`. |
| **Danh mục khách sạn** | `hotel`, `hotel_image`, `hotel_image_upload`, `amenity`, `room_type`, `room_type_amenity`, `room` | Quản lý chuỗi khách sạn, ảnh URL & ảnh upload nhị phân, tiện nghi, hạng phòng (`base_price`, `standard_occupancy`, `max_occupancy`), phòng vật lý & trạng thái phòng. |
| **Tồn phòng** | `room_availability` | Lưu số phòng trống & giá theo từng ngày cho từng `room_type`, đồng bộ công suất bằng pessimistic write lock (`AvailabilityService.syncCapacityForRoomType`). |
| **Đặt phòng** | `booking` | Lưu mã đơn (`code`), khách, khách sạn, loại phòng, `check_in`, `check_out`, `guest_count`, `total_price`, `hold_expires_at`, trạng thái và chính sách hủy/đổi ngày (`V12`). |
| **Thanh toán & Hoàn tiền** | `payment`, `payment_transaction_log` | Lưu giao dịch VNPay (`transaction_ref`, `vnp_create_date`, trạng thái), nhật ký request/response và trạng thái hoàn tiền / đối soát (`V13`). |
| **Thông báo** | `notification_log` | Lưu lịch sử gửi email / Zalo ZNS và hàng đợi retry khi gửi thất bại (`V8`, `V13`). |

### 5.2. Vòng đời trạng thái Đặt phòng (`BookingStatus`)
```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT: POST /api/bookings/hold
    PENDING_PAYMENT --> CONFIRMED: VNPay IPN / confirm
    PENDING_PAYMENT --> EXPIRED: Scheduler hết hạn giữ chỗ
    PENDING_PAYMENT --> CANCELLED: Khách/Staff hủy
    CONFIRMED --> CHECKED_IN: Staff check-in
    CONFIRMED --> CANCELLED: Hủy (tính phí & hoàn tiền nếu có)
    [*] --> CHECKED_IN: POST /api/bookings/walk-in
    CHECKED_IN --> CHECKED_OUT: Staff check-out
```

---

## 6. Đặc tả Use Case & Luồng nghiệp vụ thực tế (Guest / Staff / Admin)

### 6.1. Nhóm Khách hàng (`ROLE_GUEST`)
| Mã UC | Tên Use Case | Luồng thực tế chính |
|---|---|---|
| `UC-G1` | Đăng ký & Xác thực OTP | Nhập thông tin tại `/register` → `POST /api/auth/register` gửi mã OTP 6 số qua Gmail SMTP (cooldown Redis) → nhập OTP tại `/verify-otp` → kích hoạt `ACTIVE`. |
| `UC-G2` | Quên / Đổi mật khẩu & Hồ sơ | Yêu cầu OTP quên mật khẩu (`/forgot-password`) → đặt mật khẩu mới (`/reset-password`) hoặc đổi mật khẩu tại `/desktop/profile` → cập nhật `password_changed_at`, tự thu hồi toàn bộ JWT cũ. |
| `UC-G3` | Tìm kiếm & Khám phá khách sạn | Tìm theo địa điểm, ngày nhận/trả, số khách, tiện nghi tại `/search` hoặc `/hotels` → xem thư viện ảnh & hạng phòng tại `/hotels/[id]`. |
| `UC-G4` | Giữ chỗ & Đặt phòng (Chống trùng) | Chọn phòng sang `/book` → `POST /api/bookings/hold` khóa Redis + pessimistic lock DB → tạo đơn `PENDING_PAYMENT` có hạn giữ chỗ (`hold_expires_at`). Hết hạn tự động nhả phòng bởi `BookingExpirationScheduler`. |
| `UC-G5` | Thanh toán VNPay | Tại `/book/[id]/payment` → `POST /api/payments/bookings/{id}/create` tạo URL ký HMAC-SHA512 (múi giờ `Asia/Ho_Chi_Minh`) → khách thanh toán → VNPay gọi IPN `/api/payments/vnpay/ipn` → đơn chuyển `CONFIRMED` + gửi email xác nhận. |
| `UC-G6` | Đổi ngày & Hủy đơn có tính phí | Tại `/desktop/bookings`: xem báo giá phí hủy (`GET /api/bookings/{id}/cancellation-quote`) → hủy (`POST /api/bookings/{id}/cancel`, tự nhả tồn phòng & tạo bản ghi hoàn tiền nếu đủ điều kiện) hoặc đổi ngày (`PATCH /api/bookings/{id}/dates`). |
| `UC-G7` | Trợ lý AI tìm & so sánh phòng | Chat tự nhiên (DeepSeek) hoặc bấm **"✦ Hỏi AI về khách sạn này"** từ `/hotels/[id]` → chọn nhanh bằng Quick-Reply Chips → xem Smart Fallback khi hết phòng/vượt ngân sách → so sánh 2–3 phòng → 1-Click Booking sang `/book`. |

### 6.2. Nhóm Nhân viên lễ tân (`ROLE_STAFF`)
> **Quy tắc phạm vi:** Mọi thao tác của `ROLE_STAFF` đều bị ràng buộc chặt trong khách sạn được phân công (`assignedHotelId`) bởi `HotelAccess` ở Backend.

| Mã UC | Tên Use Case | Luồng thực tế chính |
|---|---|---|
| `UC-S1` | Theo dõi lịch phòng 14 ngày (`/staff`) | Xem lưới tình trạng phòng trống/đã đặt theo từng hạng phòng trong 14 ngày tới (`GET /api/admin/dashboard/timeline`) và danh sách 10 đơn gần nhất của khách sạn. |
| `UC-S2` | Quản lý danh sách đặt phòng (`/staff/bookings`) | Lọc đơn theo trạng thái (`PENDING_PAYMENT`, `CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT`, `CANCELLED`, `EXPIRED`), tìm theo mã đơn, xem chi tiết khách & tổng tiền. |
| `UC-S3` | Làm thủ tục Check-in (`/staff/checkin`) | Xem danh sách đơn `CONFIRMED` chờ nhận phòng → đối chiếu mã đơn/khách → bấm **Xác nhận Check-in** (`POST /api/bookings/{id}/check-in`) → đơn chuyển `CHECKED_IN`. |
| `UC-S4` | Làm thủ tục Check-out (`/staff/checkin`) | Chuyển tab Check-out xem danh sách khách đang lưu trú (`CHECKED_IN`) → bấm **Xác nhận Check-out** (`POST /api/bookings/{id}/check-out`) → đơn chuyển `CHECKED_OUT`, giải phóng phòng để dọn. |
| `UC-S5` | Tạo đơn khách vãng lai (`/staff/walk-in`) | Khách đến trực tiếp tại quầy không đặt trước → lễ tân nhập `guestEmail`/`userId`, chọn hạng phòng, ngày trả, số khách → `POST /api/bookings/walk-in` trừ tồn phòng tức thì và tạo đơn trạng thái `CONFIRMED` (sau đó bấm Check-in để chuyển `CHECKED_IN`). |
| `UC-S6` | Cập nhật trạng thái phòng vật lý (`/staff/rooms`) | Chuyển trạng thái phòng (`AVAILABLE`, `OCCUPIED`, `MAINTENANCE`, ...) qua `PATCH /api/rooms/{id}/status` để đồng bộ công suất thực tế (`AvailabilityService.syncCapacityForRoomType`). |
| `UC-S7` | Trợ lý AI Lễ tân (`/desktop/assistant` → tab *Lễ tân*) | Chọn ngày → bấm **✦ Tóm tắt & cảnh báo** (`POST /api/ai/staff`) → nhận thống kê số đơn chờ nhận/trả/đang ở/chờ thanh toán kèm **cảnh báo đơn `PENDING_PAYMENT` sắp check-in** cần gọi nhắc khách. |

### 6.3. Nhóm Quản trị viên (`ROLE_ADMIN`)
| Mã UC | Tên Use Case | Luồng thực tế chính |
|---|---|---|
| `UC-A1` | Giám sát Dashboard toàn hệ thống (`/admin`) | Xem 8 chỉ số thời gian thực (booking hôm nay/tổng, confirmed/pending hôm nay, doanh thu hôm nay/tháng, tổng khách sạn/phòng/người dùng) và danh sách khách sạn đang hoạt động. |
| `UC-A2` | Onboarding & Quản lý Khách sạn + Ảnh (`/admin/hotels`) | Tạo/sửa/ẩn khách sạn (`POST/PUT/DELETE /api/hotels`), upload ảnh nhị phân hoặc gắn ảnh URL, đặt ảnh bìa và xóa ảnh (`GET/DELETE /api/hotels/{id}/images/{imageId}`). |
| `UC-A3` | Quản lý Hạng phòng & Giá cơ sở (`/admin/room-types`) | Khai báo hạng phòng theo từng khách sạn: giá/đêm (`basePrice`), sức chứa tiêu chuẩn/tối đa, tiện nghi (`amenity`), mô tả. |
| `UC-A4` | Quản lý Phòng vật lý (`/admin/rooms`) | Tạo/sửa/xóa số phòng theo hạng phòng và đổi trạng thái phòng → backend tự đồng bộ `room_availability` bằng pessimistic write lock. |
| `UC-A5` | Quản lý Tài khoản & Phân công Staff (`/admin/users`) | Xem toàn bộ người dùng, tạo tài khoản nhân viên (`POST /api/admin/users/staff`), khóa/mở khóa tài khoản (`PATCH /api/admin/users/{id}/toggle-lock`), gán/đổi khách sạn phụ trách cho Staff (`PATCH /api/admin/users/{id}/assign-hotel`). |
| `UC-A6` | Giám sát Đặt phòng toàn chuỗi (`/admin/bookings`) | Xem, lọc, tra cứu đơn đặt phòng xuyên suốt toàn bộ khách sạn, can thiệp hủy/xác nhận khi cần. |
| `UC-A7` | Quản lý Thanh toán & Đối soát hoàn tiền (`/admin/payments`) | Theo dõi toàn bộ giao dịch VNPay + log giao dịch, thực hiện đối soát & xác nhận hoàn tiền (`PUT /api/admin/payments/{id}/refund-reconciliation`) cho các đơn hủy hợp lệ. |
| `UC-A8` | Báo cáo Công suất, Doanh thu & AI Executive Brief (`/admin/reports`, `/desktop/assistant`) | Xem báo cáo công suất theo tháng/quý/năm (`GET /api/reports/occupancy`), so sánh 2 kỳ, báo cáo doanh thu (`GET /api/reports/revenue`), in/xuất PDF qua Electron và nhận phân tích cảnh báo tự động từ AI (`< 40%` thấp, `≥ 85%` cao, biến động `±5 điểm %`). |

---

## 7. Đặc tả Backend REST API (`/api/*`)

### 7.1. Xác thực & Tài khoản (`/api/auth`)
| Method | Endpoint | Mô tả |
|---|---|---|
| `POST` | `/api/auth/register` | Đăng ký tài khoản mới + gửi OTP qua email |
| `POST` | `/api/auth/otp/send` | Gửi lại mã OTP (có cooldown Redis) |
| `POST` | `/api/auth/otp/verify` | Xác thực OTP kích hoạt tài khoản |
| `POST` | `/api/auth/login` | Đăng nhập trả Access + Refresh JWT |
| `POST` | `/api/auth/refresh` | Làm mới Access Token |
| `POST` | `/api/auth/password/change` | Đổi mật khẩu (cập nhật `password_changed_at`) |
| `POST` | `/api/auth/password/forgot` | Gửi OTP khôi phục mật khẩu |
| `POST` | `/api/auth/password/reset` | Đặt lại mật khẩu bằng OTP |

### 7.2. Khách sạn, Hạng phòng, Phòng & Tồn phòng
| Nhóm | Endpoints chính |
|---|---|
| **Hotels** (`/api/hotels`) | `GET /`, `GET /{id}`, `POST /` (Admin), `PUT /{id}` (Admin), `DELETE /{id}` (Admin), upload/xem/xóa ảnh `GET/DELETE /{id}/images/{imageId}` |
| **Room Types** (`/api/room-types`) | `GET /`, `GET /{id}`, `POST /`, `PUT /{id}`, `DELETE /` |
| **Rooms** (`/api/rooms`) | `GET /`, `POST /`, `PUT /{id}`, `DELETE /`, `PATCH /{id}/status` (Staff/Admin) |
| **Availability** (`/api/availability`) | `GET /search` (tìm phòng trống theo ngày/khách/ngân sách/tiện nghi), `GET /amenities` |

### 7.3. Đặt phòng (`/api/bookings`)
| Method | Endpoint | Mô tả |
|---|---|---|
| `POST` | `/api/bookings/hold` | Giữ chỗ tạm thời (khóa Redis + DB, đặt `hold_expires_at`) |
| `POST` | `/api/bookings/{id}/confirm` | Xác nhận đơn đặt phòng |
| `GET` | `/api/bookings/{id}/cancellation-quote` | Tính trước phí hủy / số tiền hoàn theo chính sách |
| `POST` | `/api/bookings/{id}/cancel` | Hủy đơn (nhả tồn phòng + kích hoạt hoàn tiền nếu đủ điều kiện) |
| `PATCH` | `/api/bookings/{id}/dates` | Đổi ngày nhận/trả phòng |
| `POST` | `/api/bookings/{id}/check-in` | Lễ tân làm thủ tục nhận phòng |
| `POST` | `/api/bookings/{id}/check-out` | Lễ tân làm thủ tục trả phòng |
| `POST` | `/api/bookings/walk-in` | Lễ tân tạo đơn trực tiếp cho khách vãng lai |
| `GET` | `/api/bookings/me`, `GET /{id}` | Xem danh sách đơn cá nhân / chi tiết đơn |

### 7.4. Thanh toán VNPay (`/api/payments` & `/api/admin/payments`)
- `POST /api/payments/bookings/{bookingId}/create`: Tạo URL thanh toán VNPay (ký HMAC-SHA512, múi giờ `Asia/Ho_Chi_Minh`).
- `GET /api/payments/vnpay/ipn`: Nhận callback IPN từ VNPay (xác thực chữ ký, xử lý IPN đến muộn, hủy giao dịch pending cũ, gọi `BookingService.confirmFromPayment`).
- `GET /api/payments`, `GET /api/payments/{id}`, `GET /api/payments/bookings/{bookingId}`: Tra cứu giao dịch.
- `GET /api/admin/payments`, `PUT /api/admin/payments/{id}/refund-reconciliation`: Quản trị & đối soát hoàn tiền.

### 7.5. Quản trị & Báo cáo (`/api/admin/*`, `/api/reports/*`)
- **Users (`/api/admin/users`):** `GET /`, `GET /{id}`, `POST /staff`, `PATCH /{id}/toggle-lock`, `PATCH /{id}/assign-hotel`.
- **Bookings (`/api/admin/bookings`):** `GET /` (lọc theo quyền khách sạn đối với Staff).
- **Dashboard (`/api/admin/dashboard`):** `GET /summary`, `GET /timeline`.
- **Reports (`/api/reports`):** `GET /occupancy` (theo khách sạn, khoảng ngày, nhóm `MONTH`/`QUARTER`/`YEAR`), `GET /revenue`.

---

## 8. Đặc tả Trợ lý AI Copilot (`ai-service` + Frontend AI Workspace)

### 8.1. Kiến trúc & Endpoints (`ai-service :8091`)
- Yêu cầu xác thực nội bộ bằng `Authorization: Bearer <AI_SERVICE_TOKEN>` (tối thiểu 32 ký tự khi bind `0.0.0.0`) và đối chiếu `x-hotel-backend-url` trùng `HOTEL_API_URL` (chống lệch môi trường).
- **Chế độ vận hành kép:**
  - **Structured Mode (không cần LLM key):** Toàn bộ `/v1/search`, `/v1/compare`, `/v1/faq`, `/v1/staff`, `/v1/reports` hoạt động bình thường.
  - **Natural Language Mode (DeepSeek `deepseek-chat` / OpenAI-compatible):** Bật `/v1/chat` để trích xuất intent & bộ lọc tiếng Việt tự nhiên, giữ trạng thái hội thoại nhiều lượt.

| Method | Endpoint | Chức năng |
|---|---|---|
| `GET` | `/health` | Trạng thái dịch vụ, `aiConfigured` và danh sách `capabilities` |
| `POST` | `/v1/chat` | Hội thoại tự nhiên đa lượt (định tuyến sang search/compare/faq/staff/report) |
| `POST` | `/v1/search` | Tìm phòng có cấu trúc từ tồn phòng thực tế + **Smart Fallback (`alternatives`)** |
| `POST` | `/v1/compare` | So sánh 2–3 loại phòng cùng kỳ theo giá hoặc sức chứa + gợi ý tối ưu |
| `POST` | `/v1/faq` | Giải đáp quy trình đặt phòng, VNPay, hủy phòng, kết nối ứng dụng |
| `POST` | `/v1/staff` | Tóm tắt & danh sách công việc lễ tân theo ngày/khách sạn + **Insights cảnh báo** |
| `POST` | `/v1/reports` | Báo cáo công suất (có so sánh 2 kỳ), doanh thu, tổng quan + **Executive Insights** |

### 8.2. Các tính năng Copilot nổi bật (vượt trên chatbot thông thường)
1. **Interactive Quick-Reply Chips & Thanh ngữ cảnh đang ghi nhớ:**
   - Khi thiếu thông tin (`missing`), UI tự sinh chip chọn nhanh ngay dưới tin nhắn AI (tên khách sạn thực tế từ DB, *Tối nay*, *Cuối tuần này*, *Tuần sau*, *1/2/4 khách*).
   - Thanh **"AI đang nhớ"** hiển thị các điều kiện hiện tại (địa điểm, ngày, số khách, ngân sách) kèm nút `×` gỡ nhanh từng điều kiện.
2. **Smart Fallback (Đề xuất thay thế thông minh):**
   - **Vượt ngân sách:** tự trả 2 phòng còn trống rẻ nhất gần ngân sách nhất kèm nút *"Thử phương án này →"* và *"Đặt ngay →"*.
   - **Hết phòng ngày chọn:** tự dò lịch dịch `+1 ngày` và `+2 ngày` (giữ nguyên số đêm) và tạo nút 1-click đổi ngày.
3. **Page-Aware Copilot từ trang chi tiết khách sạn:**
   - Trang `/hotels/[id]` có nút **"✦ Hỏi AI về khách sạn này"** chuyển sang `/desktop/assistant?hotelId=...&hotelName=...`, tự khóa ngữ cảnh khách sạn và đổi bộ gợi ý nhanh chuyên biệt.
4. **Actionable Room Cards & Executive AI Insights:**
   - Thẻ phòng trong khung chat có nút chọn so sánh trực tiếp và link **1-Click Booking** điền sẵn tham số sang `/book?...`.
   - Báo cáo Staff/Admin tự gắn thẻ nhận xét & cảnh báo (`warning` / `positive` / `info`) về đơn chờ thanh toán sắp check-in, công suất thấp (`< 40%`), công suất cao (`≥ 85%`) hoặc biến động bất thường (`±5 điểm %`).

---

## 9. Đặc tả Giao diện Frontend & Ứng dụng Desktop

### 9.1. Danh sách màn hình (Next.js App Router — `frontend/src/app`)
- **Khách hàng & Công khai:** `/` (Trang chủ), `/search`, `/hotels`, `/hotels/[id]`, `/book`, `/book/[id]/payment`, `/desktop/bookings`, `/desktop/profile`, `/desktop/assistant`, `/desktop/settings`.
- **Xác thực:** `/login`, `/register`, `/verify-otp`, `/forgot-password`, `/reset-password`.
- **Nhân viên lễ tân (`/staff`):** `/staff` (Tổng quan), `/staff/bookings`, `/staff/checkin`, `/staff/walk-in`, `/staff/rooms`.
- **Quản trị viên (`/admin`):** `/admin` (Dashboard), `/admin/hotels`, `/admin/room-types`, `/admin/rooms`, `/admin/bookings`, `/admin/payments`, `/admin/users`, `/admin/reports`.

### 9.2. Khả năng Desktop (Electron — `electron/`)
- **IPC Bridge (`window.desktop`):** `getInfo()`, `saveBackend(url)`, `restart()`, `print()`, `savePdf()`, `openPayment(url)`.
- **Đóng gói & Cập nhật:** `electron-builder` tạo bộ cài Windows NSIS x64 (`npm run dist` / `npm run dist:signed`), hỗ trợ kiểm tra chữ ký số và tự cập nhật qua `electron-updater` (`electron/updates.cjs`).

---

## 10. Hạ tầng Docker, Cấu hình & CI/CD

### 10.1. Docker Compose (`docker-compose.yml`, project `hotel-booking`)
| Container | Image / Build | Cổng | Ghi chú |
|---|---|---|---|
| `hotel-postgres` | `postgres:16-alpine` | `5432` | Volume bền vững `backend_postgres_data` |
| `hotel-redis` | `redis:7-alpine` | `6379` | Hỗ trợ `REDIS_PASSWORD` tùy chọn |
| `hotel-app` | `Dockerfile` (`target: backend`) | `8080`, `8091` | Healthcheck `/actuator/health/readiness` |
| `hotel-ai` | `Dockerfile` (`target: ai-service`) | dùng chung `hotel-app` | `network_mode: "service:backend"` để gọi `http://localhost:8080` nội bộ |

### 10.2. Biến môi trường bắt buộc
- **File gốc `.env`** (không commit lên Git):
  - DB & Redis: `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD`, `REDIS_PASSWORD`.
  - Bảo mật: `JWT_SECRET`, `AI_SERVICE_TOKEN` (≥ 32 ký tự), `CORS_ALLOWED_ORIGINS`.
  - Tích hợp: `GMAIL_USERNAME`, `GMAIL_APP_PASSWORD`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_RETURN_URL`, `ZALO_ENABLED`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`.
- **File `frontend/.env.local`** (khi chạy `npm run dev` trực tiếp):
  - `AI_SERVICE_URL=http://127.0.0.1:8091`
  - `AI_SERVICE_TOKEN` (khớp với `.env` gốc).

### 10.3. GitHub Actions CI/CD (`.github/workflows/`)
- `unit.yml`: Chạy `npm run test:unit` (Node policy tests + Maven backend unit tests + Python `ai-service` unittest) trên mọi nhánh.
- `booking-integration.yml`: Chạy test tích hợp & race condition đặt phòng bằng Testcontainers.
- `desktop-ci.yml`: Kiểm tra typecheck, lint, build frontend và Electron desktop smoke test.
- `windows-release.yml`: Đóng gói bản phát hành Windows NSIS.

---

## 11. Chiến lược Kiểm thử & Lưu ý vận hành

### 11.1. Bộ kiểm thử hiện có
- **Desktop policy & smoke:** `tests/policy.test.cjs`, `tests/smoke.cjs`.
- **Backend unit & security:** `AuthServiceTest`, `JwtTokenProviderTest`, `LoginAttemptServiceTest`, `SecurityRegressionTest`, `OtpServiceTest`, `AvailabilityServiceTest`, `BookingServiceTest`, `BookingExpirationSchedulerTest`, `HotelServiceTest`, `ProductionMailPolicyTest`, `VNPayRefundGatewayTest`, `ZaloNotificationServiceTest`.
- **Backend integration / concurrency:** `BookingRaceConditionIT` (Testcontainers PostgreSQL + Redis).
- **AI Service:** `ai-service/test/test_service.py` (contract, scope, HTTP error handling, search/compare/staff/report).
- **End-to-End:** Playwright (`tests/e2e/booking.spec.cjs`).

### 11.2. Hạng mục phụ thuộc cấu hình môi trường bên ngoài & điểm cần hoàn thiện thêm
- **VNPay Sandbox:** Cần điền `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` thật trong `.env` (mặc định là chuỗi mẫu nên cổng VNPay sẽ báo *"Không tìm thấy website"* nếu chưa thay).
- **Gmail SMTP:** Cần App Password hợp lệ trong `.env` để gửi email OTP/xác nhận thật.
- **Zalo ZNS:** Mặc định `ZALO_ENABLED=false`; chỉ bật khi có Zalo OA Access Token và Template ID đã duyệt.
- **Admin truy cập giao diện `/staff/*`:** Hiện các trang `/staff`, `/staff/checkin`, `/staff/bookings`, `/staff/rooms`, `/staff/walk-in` đọc mặc định `user.assignedHotelId` của nhân viên; nếu Admin (không bị gán cố định 1 khách sạn) muốn thao tác trực tiếp trên màn hình `/staff/*` thì cần gán `assignedHotelId` hoặc bổ sung dropdown chọn khách sạn giống tab AI Lễ tân.
- **Quy trình Git khuyến nghị:** Làm việc trên nhánh feature/fix → mở PR vào `staging` → chờ `Unit tests / unit` xanh → merge `staging` vào `main` (nên bật Branch Protection cho `main`).
