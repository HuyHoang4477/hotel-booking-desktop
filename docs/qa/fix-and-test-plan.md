# Kế hoạch Sửa lỗi & Kiểm thử (`hotel-booking-desktop`)

- **Branch làm việc:** `qa-codebase-audit`
- **Tài liệu tham chiếu lỗi chi tiết:** [bug-audit-report.md](./bug-audit-report.md)

---

## Giai đoạn 0: Chuẩn bị Môi trường Kiểm thử

- [ ] Cài đặt dependencies frontend (`npm run install:frontend`) để bật `npm run check` (`tsc --noEmit`) và cài thêm test runner (Vitest + Testing Library / Playwright).
- [ ] Cài đặt hoặc cấu hình Maven (`mvn` / `mvnw`) + Docker (PostgreSQL & Redis) để chạy `mvn test` và integration test (`BookingRaceConditionIT`).
- [ ] Đảm bảo `.env` có đủ biến hợp lệ (không dùng secret mặc định) khi chạy `npm run app` hoặc test tích hợp.

---

## Giai đoạn 1: Sửa Lỗi Critical & High (Bảo mật, Giao dịch, Race Condition)

### 1A. Frontend Security & Proxy
- [ ] **[FE-01]** Xóa `skipMiddlewareUrlNormalize: true` trong `frontend/next.config.mjs` và kiểm tra lại rule matching ở `frontend/src/middleware.ts`.
- [ ] **[FE-02]** Chặn `.`/`..`/ký tự đặc biệt, thêm allowlist path prefix, giới hạn kích thước body và thêm `X-Content-Type-Options: nosniff` trong `frontend/src/app/api/backend/[...path]/route.ts`.
- [ ] **[FE-03]** Sửa kiểm tra `Origin` và URL redirect hỗ trợ `https://` (`x-forwarded-proto` / `APP_ORIGIN`) trong `middleware.ts`, `backend/[...path]/route.ts`, và `gateway.ts`.
- [ ] **[FE-04]** Xác thực JWT / kiểm tra phiên server-side ở `session.ts`, `admin/layout.tsx`, và `staff/layout.tsx` thay vì chỉ decode payload không verify chữ ký.

### 1B. Backend Correctness, Payment & Concurrency
- [ ] **[BE-01]** Thêm `@EntityGraph(attributePaths = {"role", "assignedHotel"})` vào `UserRepository.findByEmail()` và nạp sẵn thông tin vào `CustomUserPrincipal`.
- [ ] **[BE-02]** Xử lý VNPay IPN đến trễ sau khi booking `EXPIRED` (tránh `RspCode=99` retry vô hạn) và ngăn tạo nhiều `PENDING` payment trùng cho cùng booking.
- [ ] **[BE-03]** Đổi `LocalDateTime.now()` sang `LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh"))` trong `VNPayGatewayService.java`.
- [ ] **[BE-04]** Dùng thao tác nguyên tử (`setIfAbsent` và Redis Lua script / `INCR`) trong `OtpService.java` để chặn race condition và lỗi hồi sinh OTP hết hạn.
- [ ] **[BE-05]** Dùng `lockForUpdate` (`PESSIMISTIC_WRITE`) trong `AvailabilityService.syncCapacityForRoomType()`.
- [ ] **[BE-06]** Loại bỏ fallback `JWT_SECRET` và mật khẩu DB yếu ở profile production/docker.

### 1C. AI Service Stability
- [ ] **[AI-01]** Bắt `http.client.HTTPException` (trả `502`) và đóng response `HTTPError` trong `ai-service/ai_service/http_client.py`.

---

## Giai đoạn 2: Sửa Lỗi Medium (Nghiệp vụ, UI/UX, Concurrency Nhẹ)

### 2A. Frontend UI & Error Handling
- [ ] **[FE-05]** Xử lý trạng thái `!user?.assignedHotelId` để hết treo loading ở `staff/bookings`, `staff/checkin`, `staff/rooms`, `staff/walk-in`.
- [ ] **[FE-06]** Validate tham số `id` (số nguyên dương) ở `/api/bookings/[id]`, `/hotels/[id]` và validate `nights > 0` ở `/book`.
- [ ] **[FE-07]** Sửa dependency `useEffect` trong `CountdownTimer.tsx` & `verify-otp/page.tsx`; dọn timer an toàn ở `book/[id]/payment/page.tsx`; tránh hydration mismatch từ `Date.now()` / `new Date()`.
- [ ] **[FE-08]** Bổ sung `try/catch`, xử lý lỗi `handleResend`, và parse `.json()` an toàn khi nhận non-JSON error từ gateway.
- [ ] **[FE-09, FE-10, FE-11]** Sửa link `/account/bookings` -> `/desktop/bookings`, dọn/sửa `postJson.ts`, validate `API_BASE_URL` và đặt `redirect: "error"` trong `apiFetch`.

### 2B. Backend Logic & Validation
- [ ] **[BE-07]** Đồng bộ độ dài `phone` (`VARCHAR(20)` / max 15–20) giữa `User.java`, `RegisterRequest.java`, `CreateStaffRequest.java`.
- [ ] **[BE-08]** Trả kết quả đồng nhất (200 OK) ở `AuthService.resendOtp()` khi email không tồn tại để chống dò email.
- [ ] **[BE-09]** Đảm bảo nhả Redis lock khi `BookingService.hold()` rollback và chỉ nhả lock sau commit ở `confirm()` / `cancel()`.
- [ ] **[BE-10]** Bổ sung điều kiện ngày nhận phòng & cập nhật trạng thái hoàn tiền/payment khi `cancel()` booking `CONFIRMED`.
- [ ] **[BE-11]** Sửa `AvailabilityService.search()` hỗ trợ đúng `rooms > 1` (`maxOccupancy * rooms` và nhân `totalPrice` với `rooms`).
- [ ] **[BE-12]** Lọc `active = true` ở query khách sạn/availability và chặn đặt phòng ở khách sạn đã xóa mềm.
- [ ] **[BE-13]** Chuyển các lỗi enum/parse/not-found/constraint (`AdminUserController`, `RoomController`, `AvailabilityService`, `AdminUserService`, `PaymentService`, `RoomTypeService`) về HTTP 400/404/409 hoặc `RspCode=04`.
- [ ] **[BE-14]** Tách `@Transactional` khỏi phần gọi mạng SMTP/Zalo trong `NotificationService` và cấu hình timeout cho `RestTemplate` ở `ZaloNotificationService`.

### 2C. AI Service Concurrency & Context
- [ ] **[AI-02]** Giải phóng `clients_lock` trước khi gọi `self._send(429, ...)` trong `server.py`.
- [ ] **[AI-03]** Đặt `self.close_connection = True` khi lỗi `Transfer-Encoding` hoặc `Content-Length` trong `_read_json()`.
- [ ] **[AI-04]** Giữ lại `choices`, `comparison`, `staff`, `report` trong `state` khi `Assistant.chat()` gặp `unsupported`.

---

## Giai đoạn 3: Mở rộng Bộ Test & Xác minh

- [ ] **[FE-12]** Thiết lập Vitest + Testing Library cho Frontend: test `middleware.ts`, `backend/[...path]/route.ts`, `gateway.ts`, `CountdownTimer`, `AssistantWorkspace`, `login`/`verify-otp`.
- [ ] **Backend Test Gaps:** Viết unit/MockMvc test cho `PaymentService` & `VNPayGatewayService`, `AdminDashboardService`/`ReportService`, `RoomService`/`RoomTypeService`, `walkIn`/`checkIn`/`checkOut`, `NotificationService`, và `@WebMvcTest` cho `GlobalExceptionHandler`.
- [ ] **[AI-05]** Bổ sung test HTTP-level cho `HotelClient`, timeout/429/`HTTPException` ở `http_client.py`, mã lỗi 404/409/415/503 ở `server.py`, và nhánh `rooms > 1` / `capacity` / `staff` / `report` ở `assistant.py` & `operations.py`.
- [ ] Chạy lại toàn bộ cổng kiểm tra:
  - `npm run check`
  - `npm test`
  - `PYTHONPATH=ai-service python3 -m unittest discover -s ai-service/test -v`
  - `mvn test` (trong `backend/`)
  - `node tests/smoke.cjs` (sau khi `npm run build`)

---

## Giai đoạn 4: Dọn dẹp & Low Priority

- [ ] **[FE-13]** Xử lý các cảnh báo ESLint (`no-explicit-any`, `no-unused-vars`, `exhaustive-deps`, `no-html-link-for-pages`).
- [ ] **[BE-15..19]** Bổ sung validation `WalkInBookingRequest`, kiểm tra tự khóa admin / `ROLE_STAFF` ở `assignHotel()`, thống nhất ngày `to` ở `ReportService`, lọc `vnp_*` & verify chữ ký ở `handleReturn()`, đặt `setFrom` ở `EmailService`.
- [ ] **[AI-06..09]** Chặt chẽ hóa `HotelClient._token()`, gọi `today_in()` 1 lần ở `operations.py`, bắt `ValueError` ở `__main__.py`, cập nhật `openapi.json`.
- [ ] **[EL-01..02]** Đồng bộ đọc `AI_SERVICE_URL` từ `.env` trong `electron/main.cjs` và xem xét cho phép ký tự `%` hợp lệ trong query của `isInternalPath()`.
