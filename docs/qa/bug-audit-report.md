# Báo cáo Kiểm tra Lỗi Toàn bộ Codebase (`hotel-booking-desktop`)

- **Branch kiểm tra:** `qa-codebase-audit` (tách từ `main`)
- **Ngày kiểm tra:** 2026-12-04
- **Phạm vi:** `frontend/` (Next.js), `backend/` (Spring Boot), `ai-service/` (Python), `electron/` + `scripts/` + `tests/`

> **Trạng thái chạy kiểm thử hiện tại:**
> - `npm test` (Electron policy unit tests): **3/3 pass**.
> - `python3 ai-service/scripts/check.py`: **Pass** (16 files Python).
> - `PYTHONPATH=ai-service python3 -m unittest discover -s ai-service/test -v`: **5/5 pass**.
> - `npm run check`: **Fail ở bước `frontend` typecheck** (`tsc: not found` do chưa cài `frontend/node_modules`).
> - `backend`: Chưa chạy test vì môi trường hiện tại chưa cài `mvn` / không có `mvnw`.

---

## Tóm tắt theo mức độ nghiêm trọng

| Mức độ | Frontend | Backend | AI Service | Electron / Scripts | Tổng |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Critical** | 1 | 0 | 0 | 0 | **1** |
| **High** | 3 | 6 | 1 | 0 | **10** |
| **Medium** | 8 | 8 | 4 | 0 | **20** |
| **Low** | 1 | 5 | 4 | 2 | **12** |
| **Tổng** | **13** | **19** | **9** | **2** | **43** |

---

## 1. Critical

### [FE-01] Bypass Middleware URL Normalization (`skipMiddlewareUrlNormalize: true`)
- **Vị trí:** `frontend/next.config.mjs:9`, `frontend/src/middleware.ts:7-14`
- **Mô tả:** `nextConfig` bật `skipMiddlewareUrlNormalize: true`. Trong `middleware.ts`, kiểm tra route (`/admin`, `/staff`, `/book`) và kiểm tra CSRF `Origin` cho `/api/` khớp chuỗi thô `request.nextUrl.pathname`. Kẻ tấn công có thể gửi `/%61dmin` hoặc `/%61pi/...` để vượt qua guard phân quyền và CSRF check trong middleware trong khi Next.js vẫn route bình thường.
- **Hướng sửa:** Xóa `skipMiddlewareUrlNormalize: true` trong `frontend/next.config.mjs` (hoặc chuẩn hóa/decode pathname an toàn trước khi match trong `middleware.ts`).
- **Test cần viết:** Request tới `/%61dmin` không cookie phải redirect `/login`; `POST /%61pi/bookings/hold` với cross-origin phải trả `403`.

---

## 2. High

### [FE-02] Path Traversal & Proxy Backend Không Giới Hạn tại `/api/backend/[...path]`
- **Vị trí:** `frontend/src/app/api/backend/[...path]/route.ts:5-24`
- **Mô tả:**
  1. Dòng 13 ghép `${API_BASE_URL}/api/${(await params).path.map(encodeURIComponent).join("/")}` — `encodeURIComponent("..")` vẫn là `".."`, cho phép thoát khỏi `/api/` trên backend.
  2. Không có allowlist endpoint nào được phép proxy.
  3. Dòng 19 forward `content-type` từ upstream mà không có `X-Content-Type-Options: nosniff` hay giới hạn MIME type.
  4. Dòng 10 gán cứng `"Content-Type": "application/json"` cho cả `GET`/`HEAD` và dòng 15 đọc `request.text()` không giới hạn dung lượng.
- **Hướng sửa:** Chặn mọi segment `.` / `..` / `/` / `\`, áp dụng allowlist prefix đường dẫn backend, thêm `X-Content-Type-Options: nosniff`, giới hạn body size.
- **Test cần viết:** `GET /api/backend/..%2factuator%2fhealth` và `GET /api/backend/unknown/path` phải trả `400`/`404` trước khi gọi upstream.

### [FE-03] Lỗi Kiểm tra `Origin` HTTPS & Hardcode `http://` trong Middleware và Proxy
- **Vị trí:** `frontend/src/middleware.ts:7,13`, `frontend/src/app/api/backend/[...path]/route.ts:6`, `frontend/src/lib/ai/gateway.ts:41`
- **Mô tả:** Middleware và proxy kiểm tra `origin !== "http://" + host` và redirect về `"http://" + host`. Khi chạy sau HTTPS/reverse proxy, trình duyệt gửi `Origin: https://<host>` nên mọi request `POST`/`PUT`/`PATCH`/`DELETE` tới `/api/*` đều bị chặn `403`. Ngoài ra còn tin tưởng thô header `Host`.
- **Hướng sửa:** Xác định expected origin theo `x-forwarded-proto` (nếu tin cậy) hoặc `request.nextUrl.origin` / biến môi trường `APP_ORIGIN`, và redirect bằng URL tương đối hoặc origin đã xác thực.
- **Test cần viết:** Giả lập `POST /api/auth/login` với `Origin: https://app.example.com`, `x-forwarded-proto: https`, `Host: app.example.com` -> không bị `403`; cross-origin trả `403`.

### [FE-04] Giải mã JWT Không Xác Minh Chữ Ký để Chặn Route & Layout
- **Vị trí:** `frontend/src/lib/auth/jwt.ts:27-40`, `frontend/src/middleware.ts:11-12`, `frontend/src/lib/auth/session.ts:13-32`, `frontend/src/app/admin/layout.tsx:1`, `frontend/src/app/staff/layout.tsx:1`
- **Mô tả:** `decodeJwtPayload()` chỉ Base64-decode payload không verify chữ ký. Hai layout `admin/layout.tsx` và `staff/layout.tsx` chỉ pass-through `<>{children}</>`. Cookie `hbs_access_token` giả mạo chưa ký vẫn mở được giao diện `/admin` hoặc `/staff`.
- **Hướng sửa:** Verify chữ ký JWT ở `session.ts` hoặc kiểm tra phiên qua `/api/auth/me` trên server trong `admin/layout.tsx` và `staff/layout.tsx`.
- **Test cần viết:** Gửi cookie `hbs_access_token` giả mạo `ROLE_ADMIN` (chưa ký hợp lệ) tới `/admin` -> phải redirect `/login`.

### [BE-01] `LazyInitializationException` trên `User.role` & `User.assignedHotel` khi Xác thực JWT
- **Vị trí:** `backend/src/main/java/com/hotel/booking/user/entity/User.java:33-40`, `backend/src/main/java/com/hotel/booking/user/repository/UserRepository.java:14`, `backend/src/main/java/com/hotel/booking/security/CustomUserDetailsService.java:18-22`, `backend/src/main/java/com/hotel/booking/security/JwtAuthenticationFilter.java:36-43`, `backend/src/main/java/com/hotel/booking/security/HotelAccess.java:20-24`, `backend/src/main/java/com/hotel/booking/auth/AuthController.java:30-35`
- **Mô tả:** `User.role` và `User.assignedHotel` dùng `FetchType.LAZY`. `findByEmail()` không `JOIN FETCH`/`@EntityGraph` và không `@Transactional`. Khi `JwtAuthenticationFilter` chạy ngoài persistence context, truy cập `user.getRole().getName()` hoặc `user.getAssignedHotel().getId()` gây `LazyInitializationException`.
- **Hướng sửa:** Thêm `@EntityGraph(attributePaths = {"role", "assignedHotel"})` vào `UserRepository.findByEmail()` và trích xuất sẵn `roleName`, `assignedHotelId` trong `CustomUserPrincipal`.
- **Test cần viết:** `@SpringBootTest` + `MockMvc` xác thực JWT `ROLE_STAFF` có `assignedHotel` gọi `GET /api/auth/me`, `GET /api/admin/bookings`, `GET /api/admin/dashboard/timeline`.

### [BE-02] VNPay IPN Lỗi `RspCode=99` Khi Hold Hết Hạn Trước IPN & Cho Phép Nhiều `PENDING` Payment
- **Vị trí:** `backend/src/main/java/com/hotel/booking/payment/service/PaymentService.java:66-97,105-172`, `backend/src/main/java/com/hotel/booking/booking/service/BookingService.java:140-159`, `backend/src/main/java/com/hotel/booking/payment/repository/PaymentRepository.java:12`
- **Mô tả:** `holdDurationMinutes = 10` trong khi `VNPayProperties.expireMinutes = 15`. Nếu khách thanh toán sau phút thứ 10 (hoặc scheduler đã chuyển booking sang `EXPIRED`), IPN gọi `bookingService.confirm()` -> ném `InvalidBookingStateException` -> `processIpn()` rollback `Payment` về `PENDING` và trả `RspCode=99`, khiến VNPay retry vô hạn dù khách đã bị trừ tiền. Ngoài ra `createForBooking()` tạo mới `PENDING` payment mỗi lần gọi mà không hủy payment cũ.
- **Hướng sửa:** Xử lý rõ luồng IPN đến trễ (nếu `EXPIRED`/`CANCELLED` thì đánh dấu `REFUND_REQUIRED`/`PAID_LATE` và trả `RspCode=00`); trong `createForBooking()` tái sử dụng hoặc hủy `PENDING` payment trước đó.
- **Test cần viết:** Unit test `PaymentService.handleIpn()` khi booking đã `EXPIRED` và khi gọi `createForBooking()` 2 lần liên tiếp.

### [BE-03] VNPay `vnp_CreateDate` / `vnp_ExpireDate` Dùng Timezone Mặc Định JVM Thay Vì `Asia/Ho_Chi_Minh`
- **Vị trí:** `backend/src/main/java/com/hotel/booking/payment/service/VNPayGatewayService.java:42,56-57`
- **Mô tả:** `LocalDateTime.now()` lấy timezone mặc định của container/server (thường là UTC), lệch 7 giờ so với VNPay (`GMT+7`), khiến link thanh toán bị từ chối hết hạn.
- **Hướng sửa:** Dùng `LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh"))`.
- **Test cần viết:** Unit test đặt `TimeZone.setDefault(UTC)` và kiểm tra `vnp_CreateDate`/`vnp_ExpireDate` đúng `GMT+7`.

### [BE-04] Race Condition (TOCTOU) & Hồi Sinh OTP Hết Hạn trong `OtpService`
- **Vị trí:** `backend/src/main/java/com/hotel/booking/otp/OtpService.java:42-57,63-91`
- **Mô tả:** `verify()` đọc `get` -> check -> `getExpire` -> `set` không nguyên tử, cho phép request song song vượt `maxAttempts`. Nếu key vừa hết hạn giữa `get` và `getExpire`, `remainingTtl` trả `-2` và dòng 88 dùng lại `otpProperties.getTtlSeconds()`, làm sống lại OTP đã hết hạn. `generate()` cũng check `hasKey` rồi mới `set` không nguyên tử.
- **Hướng sửa:** Dùng `setIfAbsent` cho cooldown và Redis Lua script (hoặc key `INCR` riêng) trong `verify()`.
- **Test cần viết:** Integration test gọi `verify()` song song với Redis Testcontainer để xác nhận không vượt `maxAttempts`.

### [BE-05] Lost-Update Race Condition trong `AvailabilityService.syncCapacityForRoomType()`
- **Vị trí:** `backend/src/main/java/com/hotel/booking/availability/service/AvailabilityService.java:50-86`
- **Mô tả:** `syncCapacityForRoomType()` đọc `RoomAvailability` bằng `findByRoomTypeIdAndDateBetweenOrderByDate()` (không khóa `PESSIMISTIC_WRITE`), dễ ghi đè `availableCount` khi chạy song song với `reserve()` / `release()`.
- **Hướng sửa:** Dùng `availabilityRepository.lockForUpdate(roomTypeId, from, to)`.
- **Test cần viết:** Integration test chạy song song `RoomService.create()` và `BookingService.hold()`.

### [BE-06] Fallback `JWT_SECRET` & Mật khẩu DB Mặc Định Kém An Toàn
- **Vị trí:** `backend/src/main/resources/application.yml:70`, `backend/src/main/resources/application-docker.yml:4-5`
- **Mô tả:** `JWT_SECRET` có giá trị mặc định tĩnh `change-this-secret-in-production-min-32-chars`; `application-docker.yml` fallback `admin` / `admin123`.
- **Hướng sửa:** Bỏ default secret/password ở profile non-dev hoặc fail-fast khi khởi động nếu thiếu/yếu.
- **Test cần viết:** Startup test xác nhận `JwtTokenProvider` từ chối secret mặc định/ngắn ở production profile.

### [AI-01] `http_client.py` Không Bắt `http.client.HTTPException` & Rò Rỉ Socket trên `HTTPError`
- **Vị trí:** `ai-service/ai_service/http_client.py:28-51`
- **Mô tả:** `request_json()` không bắt `http.client.HTTPException` (`IncompleteRead`, `BadStatusLine`), làm `server.py` trả `500 INTERNAL_ERROR` thay vì `502 <label>_INVALID_RESPONSE`. Ngoài ra `except urllib.error.HTTPError as error:` không gọi `error.close()`.
- **Hướng sửa:** Thêm `http.client.HTTPException` vào `except` ở dòng 44 và đóng `error` bằng `with error:` / `finally: error.close()`.
- **Test cần viết:** Raw socket server đóng kết nối giữa chừng hoặc trả status line rác -> `request_json()` phải ném `AppError(502, "*_INVALID_RESPONSE")`.

---

## 3. Medium

### Frontend
- **[FE-05] Treo Loading Vô Hạn ở Các Trang `/staff/*` cho `ROLE_ADMIN` hoặc Staff Chưa Gán Khách Sạn:** `frontend/src/app/staff/bookings/page.tsx:32`, `frontend/src/app/staff/checkin/page.tsx:24`, `frontend/src/app/staff/rooms/page.tsx:21`, `frontend/src/app/staff/walk-in/page.tsx:26` chỉ `setLoading(false)` khi có `user?.assignedHotelId`.
- **[FE-06] Tham Số Số Không Kiểm Tra (`NaN` gửi lên Backend):** `frontend/src/app/api/bookings/[id]/route.ts:13,30,35`, `frontend/src/app/hotels/[id]/page.tsx:23-24`, `frontend/src/app/book/page.tsx:30-32,67` (chấp nhận `id` không hợp lệ hoặc `checkOut <= checkIn` gây `NaN ₫` / tổng âm).
- **[FE-07] Lỗi Hydration SSR/Client & Tạo Lại Timer Liên Tục:** `frontend/src/components/CountdownTimer.tsx:12-32` (`remainingSeconds` trong deps `useEffect`), `frontend/src/app/verify-otp/page.tsx:21-25` (`cooldown` trong deps), `frontend/src/app/book/[id]/payment/page.tsx:9,20`, `frontend/src/components/SearchForm.tsx:16-26,57`, `frontend/src/app/staff/walk-in/page.tsx:17-18`, `frontend/src/app/admin/page.tsx:66`, `frontend/src/app/admin/reports/page.tsx:11-12`.
- **[FE-08] Thiếu `try/catch` & Parse `.json()` Không An Toàn Khi Lỗi:** `frontend/src/app/admin/hotels/page.tsx:48`, `frontend/src/app/admin/room-types/page.tsx:53`, `frontend/src/app/admin/users/page.tsx:45,50`, `frontend/src/app/staff/rooms/page.tsx:34`, `frontend/src/app/verify-otp/page.tsx:99-103` (`handleResend` im lặng khi `!res.ok`), `frontend/src/app/login/page.tsx:36,41`, `frontend/src/app/register/page.tsx:36`, `frontend/src/app/book/page.tsx:50`, `frontend/src/components/AssistantWorkspace.tsx:71`.
- **[FE-09] Link Chết `/account/bookings` & Lệch Redirect Sau `logout()`:** `frontend/src/components/Navbar.tsx:22-26,88,151`, `frontend/src/components/Footer.tsx:36` (route thực tế là `/desktop/bookings`; `Navbar.tsx` redirect `/` khác `AuthContext.tsx` redirect `/login`).
- **[FE-10] Module Trùng & Sai Tên `frontend/src/lib/http/postJson.ts:1-23`:** Nội dung là bản sao của `authFetch` thay vì helper `postJson`.
- **[FE-11] Không Validate `API_BASE_URL` & Thiếu `redirect: "error"` trong `apiFetch`:** `frontend/src/lib/api/client.ts:11,68-79`.
- **[FE-12] Thiếu Hoàn Toàn Automated Test cho Frontend:** `frontend/package.json:5-11` chưa có test runner hay file test nào.

### Backend
- **[BE-07] Lệch Độ Dài/Pattern `phone` giữa DTO, Entity và DB:** `RegisterRequest.java:25` (8–15 ký tự), `User.java:26` (`length = 10`), `CreateStaffRequest.java:31` (`@Size(max = 10)`), `V2__create_inventory_tables.sql:25` (`VARCHAR(20)`).
- **[BE-08] Lộ Email Tồn Tại (Email Enumeration) trong `AuthService.resendOtp()`:** `AuthService.java:73-83`, `AuthController.java:46-50` trả `401` khi email không tồn tại thay vì 200 chung.
- **[BE-09] Kẹt Redis Lock trong `BookingService.hold()` Khi `save()` Lỗi / Nhả Lock Trước Commit:** `BookingService.java:97-131,152,175`.
- **[BE-10] `BookingService.cancel()` Cho Hủy Booking `CONFIRMED` Đã Thanh Toán Không Kiểm Tra Ngày Nhận Phòng & Không Xử Lý Refund:** `BookingService.java:161-180`.
- **[BE-11] `AvailabilityService.search()` Sai Logic Khi Tìm Nhiều Phòng (`rooms > 1`):** `AvailabilityService.java:103,128` (so `maxOccupancy >= guests` của 1 phòng và không nhân `totalPrice` với `roomsRequested`).
- **[BE-12] Khách Sạn Đã Xóa Mềm (`active = false`) Vẫn Hiện và Đặt Được:** `HotelService.java:45-60`, `HotelRepository.java:12-16`, `AvailabilityService.java:98-100`, `BookingService.java:85-86,235-236`.
- **[BE-13] Exception Chưa Bắt Trả `500` Thay Vì `400`/`404`/`409`:** `AdminUserController.java:40`, `RoomController.java:60`, `AvailabilityService.java:53`, `AdminUserService.java:59`, `PaymentService.java:134`, `RoomTypeService.java:65`.
- **[BE-14] Chạy SMTP & Zalo HTTP Blocking I/O Bên Trong `@Transactional` & `RestTemplate` Không Timeout:** `NotificationService.java:56-114`, `ZaloNotificationService.java:38,60-61`.

### AI Service
- **[AI-02] `_rate_limit()` Giữ `clients_lock` Trong Lúc Ghi Socket `self._send(429, ...)`:** `ai-service/ai_service/server.py:105-129` (client chậm có thể block mọi thread khác).
- **[AI-03] `_read_json()` Không Đóng Kết Nối Keep-Alive Khi Lỗi Framing (`Transfer-Encoding` / `Content-Length` Lỗi):** `ai-service/ai_service/server.py:83-95`.
- **[AI-04] `Assistant.chat()` Làm Mất `context` (`choices`, `comparison`, `staff`, `report`) Khi `unsupported` Không Rỗng:** `ai-service/ai_service/assistant.py:116-123`.
- **[AI-05] Khoảng Trống Test Coverage Lớn ở `test_service.py`:** `HotelClient` (0% HTTP-level test), `http_client` timeouts/429/redirects, `server.py` 404/409/415/503, và các nhánh `rooms > 1`, `capacity`, `staff`/`report` edge cases.

---

## 4. Low & Cleanup

- **Frontend (`[FE-13]`):** Cảnh báo ESLint/TS (`no-explicit-any` ở `staff/rooms/page.tsx:34`, `admin/rooms/page.tsx:67`; `no-unused-vars` ở 5 file; `react-hooks/exhaustive-deps` ở 8 trang; `no-html-link-for-pages` ở `error.tsx:3`, `admin/page.tsx:93`).
- **Backend (`[BE-15..19]`):** `WalkInBookingRequest` thiếu `@FutureOrPresent`/`@Max(20)` và `walkIn()` không kiểm tra `User` `ACTIVE`; `AdminUserService.toggleLock()` cho tự khóa chính mình và `assignHotel()` không kiểm tra `ROLE_STAFF`; lệch ngày `to` inclusive/exclusive giữa `ReportService.java:48` và `AdminDashboardService.java:113`; `VNPayGatewayService.verifySignature()` hash cả non-`vnp_*` params và `PaymentController.handleReturn()` không verify chữ ký; `EmailService.java:100-107` thiếu `helper.setFrom(...)`.
- **AI Service (`[AI-06..09]`):** `HotelClient._token()` cho phép non-ASCII/khoảng trắng gây `502` thay vì `401` (`hotel_client.py:69-72`); `operations.py:166-172` gọi `today_in()` 2 lần và thiếu `hotelId` ở `inhouse` clarification; `__main__.py:35-42` không bắt `ValueError` từ `load_config()`; `openapi.json` thiếu `totalRows` trong `AssistantResponse` và thiếu mô tả `401 AUTH_REQUIRED`.
- **Electron & Policy (`[EL-01..02]`):** `electron/main.cjs:112-122` chỉ đọc `AI_SERVICE_TOKEN` từ `.env` mà không đọc `AI_SERVICE_URL` (khác `scripts/launch.cjs:85`); `electron/policy.cjs:27` cấm ký tự `%` trong `isInternalPath()` nên đường dẫn nội bộ có query URL-encoded sẽ bị từ chối nếu đi qua `navigate()`.
