# LuxHotel Desktop – Rà soát tiến độ dự án

> **Cập nhật 20/12/2026:** Bản rà soát ban đầu bên dưới được lập ngày 24/11/2026 (ở commit `c92e692`). Hiện toàn bộ các hạng mục trọng tâm (Spring Boot 3.5.16 / Java 25, Auth/OTP/Quên mật khẩu/Hồ sơ, Admin Bootstrap, Upload ảnh, Hoàn tiền & đối soát, Báo cáo doanh thu CSV/PDF, AI Copilot DeepSeek, 18 khách sạn & bộ lọc OTA, nâng cấp UI/SEO) **đã hoàn thành** — xem trạng thái hiện tại mới nhất tại [PLAN.md](PLAN.md), [spec.md](spec.md) và [DEMO_CHECKLIST_AND_SCENARIO.md](DEMO_CHECKLIST_AND_SCENARIO.md).

Ngày rà soát gốc: 24/11/2026. Dựa trên đọc mã nguồn tại commit `c92e692`; **chưa chạy toàn bộ luồng end-to-end** (xem mục 6).

## 1. Tổng quan kiến trúc

| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| `backend/` | Spring Boot 3.3, Java 21, PostgreSQL 16, Redis 7, Flyway | API nghiệp vụ, JWT, OTP, VNPay, email |
| `frontend/` | Next.js (App Router), Tailwind | Giao diện cho 3 vai trò GUEST / STAFF / ADMIN |
| `electron/` | Electron 45 | Vỏ desktop, cookie HttpOnly, chính sách điều hướng, cấu hình backend URL |
| `ai-service/` | Python (stdlib) | Trợ lý LuxStay: tìm phòng, so sánh, FAQ, báo cáo |

## 2. Đã làm được

### Backend
- **Auth**: đăng ký, xác thực OTP, đăng nhập, refresh token (JWT access/refresh), khóa tài khoản (LOCKED), `GET /me`.
- **Phân quyền**: `@PreAuthorize` theo ROLE_GUEST/STAFF/ADMIN, kèm `HotelAccess` giới hạn nhân viên theo khách sạn được phân công. Có test hồi quy bảo mật.
- **Khách sạn / loại phòng / phòng**: CRUD (ADMIN), đổi trạng thái phòng (STAFF/ADMIN), ảnh khách sạn, tiện nghi. Dữ liệu mẫu ở migration V10.
- **Tồn phòng**: bảng `room_availability`, tìm phòng trống theo ngày.
- **Đặt phòng**: giữ phòng (hold) có hạn, khóa Redis chống đặt trùng, hủy, check-in, check-out, walk-in, scheduler tự nhả phòng khi hết hạn. Có test race condition (Testcontainers).
- **Thanh toán VNPay**: tạo URL, xác thực chữ ký HMAC-SHA512, return + IPN, nhật ký giao dịch.
- **Thông báo**: email xác nhận đặt phòng / thanh toán (Thymeleaf), bảng `notification_log`.
- **Admin**: quản lý người dùng, tạo STAFF, khóa/mở khóa, gán khách sạn, dashboard timeline/summary, báo cáo công suất.
- **Test backend**: AuthService, JWT, OTP, Availability, Booking, Scheduler, HotelService, SecurityRegression, BookingRaceCondition IT.

### Frontend / Desktop
- Trang khách: trang chủ, tìm kiếm, danh sách và chi tiết khách sạn, đặt phòng, trang thanh toán, danh sách đặt phòng của tôi.
- Khu STAFF: tổng quan, danh sách đặt phòng, check-in, walk-in, trạng thái phòng.
- Khu ADMIN: dashboard, khách sạn, loại phòng, phòng, người dùng, đặt phòng, thanh toán, báo cáo.
- Trang Trợ lý AI, cài đặt kết nối backend.
- Electron: cookie HttpOnly, refresh phiên, chặn loopback không có khóa app, renderer không có Node, xuất PDF, bộ cài NSIS.
- Test desktop: `tests/policy.test.cjs`, `tests/smoke.cjs` (backend giả lập).

### AI service
- Tìm phòng, so sánh, FAQ, trợ lý nhân viên, báo cáo quản trị; biểu mẫu có cấu trúc chạy **không cần LLM**.

## 3. OTP: thực tế là gì (về nhận định "OTP giả")

Mã OTP **không phải giả**: sinh 6 số bằng `SecureRandom`, lưu Redis có TTL, giới hạn số lần nhập sai và cooldown gửi lại (`OtpService`). Tuy nhiên có các vấn đề khiến nó **trông như giả và chưa dùng được thật**:

| # | Vấn đề | Chi tiết | Mức độ |
|---|---|---|---|
| 1 | **Gửi email thất bại bị nuốt lỗi** | `EmailService.sendOtpEmail` là `@Async` fire-and-forget, bắt mọi exception chỉ ghi log. `POST /register` vẫn trả 201 và UI chuyển sang trang nhập OTP dù email không hề tới. | Cao |
| 2 | **SMTP đang sai cấu hình** | `/actuator/health` báo `mail: DOWN`, Gmail trả `535 Username and Password not accepted`. Hiện không ai nhận được OTP. | Cao (chặn đăng ký) |
| 3 | **OTP chỉ dùng cho đăng ký** | `OtpPurpose` chỉ phục vụ `REGISTER`. Đăng nhập chỉ bằng mật khẩu, không có 2FA. | Trung bình |
| 4 | **Không có quên / đặt lại mật khẩu** | Không có endpoint hay trang nào. Người dùng mất mật khẩu thì không tự khôi phục được. | Cao |
| 5 | **Xác minh số điện thoại** | `phone` chỉ lưu, không xác minh. | Thấp |
| 6 | **`/otp/send` lộ thông tin** | Trả lỗi khác nhau khi email không tồn tại, có thể dùng để dò tài khoản (ghi chú trong mã nói chống lộ nhưng trả `InvalidCredentials`). Cần kiểm tra thống nhất. | Thấp |

Việc cần làm: (a) sửa App Password Gmail trong `backend/.env`; (b) cho `register`/`resend` báo lỗi thật khi gửi email thất bại (hoặc hàng đợi + trạng thái), (c) bổ sung quên mật khẩu, (d) tùy chọn OTP cho đăng nhập.

## 4. Module chưa hoàn chỉnh / còn giả lập

| Module | Hiện trạng | Việc còn thiếu |
|---|---|---|
| **Zalo ZNS** | `app.zalo.enabled=false` mặc định: chỉ ghi log "CHẾ ĐỘ GIẢ LẬP" và trả `true` (ghi nhật ký SENT dù không gửi). Chưa có refresh token Zalo. | Tạo OA + template, làm mới token, hoặc bỏ module; sửa để chế độ giả lập không ghi SENT. |
| **Fallback thông báo** | `NotificationService` có chú thích "điểm mở rộng" fallback Zalo → email, chưa làm. Không có retry cho thông báo FAILED. | Retry/queue, fallback kênh. |
| **Tài khoản ADMIN/STAFF đầu tiên** | Migration chỉ seed 3 role, **không có user nào**, không có bootstrap admin. Không thể vào khu ADMIN từ DB trống. | Seed admin từ biến môi trường hoặc script khởi tạo. |
| **VNPay** | Mã xong, chưa kiểm thử với sandbox thật (theo `VALIDATION.md`). Cần `return-url` trỏ về app desktop. | Test sandbox, kiểm tra IPN từ ngoài (cần địa chỉ public hoặc tunnel). |
| **Hoàn tiền / hủy có phí** | Không thấy endpoint refund. Hủy đặt phòng chưa gắn hoàn tiền. | Quy tắc hủy + refund VNPay. |
| **Quản lý ảnh khách sạn** | Có bảng và hiển thị; trang admin chưa có upload ảnh (chỉ URL). | Upload hoặc quản lý ảnh. |
| **Đánh giá, hồ sơ cá nhân, đổi mật khẩu** | Không có. | Tùy mức ưu tiên. |
| **Ngoại tuyến, tự cập nhật, chữ ký số** | `VALIDATION.md` ghi rõ chưa có. | Auto-update (electron-updater), code signing. |
| **Báo cáo** | Chỉ `occupancy` ở backend; doanh thu dựa vào AI/dashboard. | Báo cáo doanh thu chuẩn, xuất file. |
| **AI hội thoại tự nhiên** | Cần `LLM_API_KEY`/`LLM_MODEL`, chưa kiểm thử với provider thật. | Chọn provider và test. |
| **Mã gốc Next.js** | 19 cảnh báo lint (hook deps, `<img>`, biến thừa); 9 lỗ hổng `npm audit` trong `frontend` (2 high). | Dọn lint, rà soát `npm audit` (không dùng `audit fix` mù). |
| **Tài liệu** | `backend/docs` còn mô tả cả website gốc; README root còn nhắc nhánh `codex/desktop` trong khi repo đang ở `main`. | Cập nhật. |
| **Healthcheck Docker** | Container `unhealthy` vì health gộp `mail`. | Tắt `management.health.mail` hoặc dùng readiness riêng. |

## 5. Rủi ro cần lưu ý
- Backend `.env` (có khóa thật) bị Git bỏ qua. Đừng commit; Gmail App Password sai nên cần cấp mới.
- Cổng 8080 và tên container trùng với dự án gốc `D:\hotel-booking`; chỉ chạy một bộ.
- HTTP chỉ dành cho loopback/mạng nội bộ; kết nối Internet phải dùng HTTPS.

## 6. Giới hạn của bản rà soát này
Rà soát bằng đọc mã và kiểm tra nhanh `/api/hotels` (200) và `/actuator/health` (db UP, mail DOWN). **Chưa** chạy `mvn test`, `npm test`, `npm run build` hay thao tác giao diện. Tuyên bố "đã làm" ở mục 2 phản ánh mã có mặt, chưa phải đã được kiểm chứng chạy đúng.

## 7. Đề xuất thứ tự ưu tiên
1. Sửa SMTP Gmail + báo lỗi thật khi gửi OTP thất bại.
2. Bootstrap tài khoản ADMIN để test được khu quản trị.
3. Quên / đặt lại mật khẩu.
4. Build + chạy app, test tay 3 luồng GUEST / STAFF / ADMIN.
5. Test VNPay sandbox.
6. Quyết định giữ hay bỏ Zalo; sửa nhật ký SENT giả.
7. Đóng gói, ký số, tự cập nhật.
