# Kế hoạch hoàn thiện LuxHotel Desktop (theo module)

Cập nhật: 20/12/2026. Trạng thái: ✅ xong · 🟡 một phần / chờ nghiệm thu môi trường ngoài · ⬜ chưa làm.
Tài liệu liên quan: [spec.md](spec.md) · [DEMO_CHECKLIST_AND_SCENARIO.md](DEMO_CHECKLIST_AND_SCENARIO.md) · [PROJECT_STATUS.md](PROJECT_STATUS.md) · [OTP_EMAIL_SETUP.md](OTP_EMAIL_SETUP.md) · [TEST_CHECKLIST.md](TEST_CHECKLIST.md).

## Giai đoạn 0: nền tảng để test được (✅ xong)

| # | Việc | Trạng thái | Ghi chú |
|---|---|---|---|
| 0.1 | Tạo ADMIN đầu tiên | ✅ | `ADMIN_EMAIL`, `ADMIN_PASSWORD` trong `.env`; `AdminBootstrap` tạo khi khởi động nếu chưa có |
| 0.2 | Quên / đặt lại mật khẩu | ✅ | `POST /api/auth/password/forgot`, `/reset`; trang `/forgot-password`, `/reset-password`; có test |
| 0.3 | Sửa lỗi OTP gửi mail giả | ✅ | Gửi đồng bộ, báo 503 khi lỗi; Gmail SMTP đã cấu hình và test thực tế |
| 0.4 | Sửa 403 với mọi request có token | ✅ | Đã nạp sẵn role & assignedHotel bằng `@EntityGraph` |
| 0.5 | Test 3 luồng GUEST/STAFF/ADMIN | ✅ | Đã kiểm thử toàn bộ Use Case Mục 6 qua API & trình duyệt thật với 3 tài khoản test |

## Module 1: Auth và tài khoản (✅ hoàn thiện)
- ✅ Đăng ký, OTP email thật, đăng nhập, refresh, khóa tài khoản, quên / đặt lại mật khẩu.
- ✅ Đổi mật khẩu khi đã đăng nhập (`POST /api/auth/password/change`); trang `/desktop/profile`.
- ✅ Hồ sơ cá nhân: xem và sửa họ tên, số điện thoại (`PUT /api/auth/profile`); `/me` trả thêm `fullName`, `phone`.
- ✅ Giới hạn đăng nhập sai: 5 lần sai trong 15 phút thì khóa tạm theo email (Redis, 429), tính cả email không tồn tại; cấu hình `app.login.*`.
- ✅ Thu hồi phiên: đổi hoặc đặt lại mật khẩu làm mọi token cũ (access và refresh) mất hiệu lực (cột `password_changed_at`, migration V11).
- ✅ Mật khẩu STAFF do admin tạo cũng tối thiểu 8 ký tự; tham số thiếu hoặc sai trả 400 thay vì 500.
- ⬜ Chưa làm (tùy chọn, ngoài phạm vi): OTP cho đăng nhập (2FA), đăng nhập mạng xã hội, xóa tài khoản.
- Lưu ý: logout chỉ xóa cookie phía client, token cũ vẫn dùng được đến khi hết hạn (access 30 phút, refresh 7 ngày) trừ khi đổi mật khẩu. Muốn thu hồi tức thì cần danh sách đen trong Redis.

## Module 2: Khách sạn, loại phòng, phòng (Inventory)
- ✅ CRUD, ảnh theo URL, tiện nghi, dữ liệu mẫu.
- ✅ Admin tải lên, xem và xóa ảnh khách sạn. Hỗ trợ JPG hoặc PNG tối đa 2 MB, lưu trong PostgreSQL qua migration V12.
- ✅ Vô hiệu hóa khách sạn và loại phòng, giữ lịch sử đặt phòng. Chặn khi còn đơn chờ thanh toán, đã xác nhận hoặc đã nhận phòng.
- ✅ Admin thêm, sửa và xóa mềm phòng vật lý, chọn tiện nghi cho loại phòng. Chặn xóa phòng đang có khách hoặc khi tồn còn lại không đủ đáp ứng đặt phòng.
- Xong khi: admin quản lý đầy đủ không cần SQL.

## Module 3: Tồn phòng và tìm kiếm (Availability)
- ✅ Tìm phòng trống theo ngày; bảng tồn 365 ngày.
- ✅ Gia hạn tồn khi khởi động và lúc 00:00 hằng ngày theo giờ Việt Nam. Dùng `app.availability.init-horizon-days` (mặc định 365).
- ✅ Lọc theo giá mỗi đêm, toàn bộ tiện nghi được chọn và số khách mỗi phòng.

## Module 4: Đặt phòng (Booking)
- ✅ Giữ phòng, hủy, check-in, check-out, walk-in, tự nhả phòng hết hạn, chống đặt trùng. Lễ tân tạo đơn tại quầy bằng email tài khoản khách. API hỗ trợ cả ID khách cho tích hợp hiện có.
- ✅ Đơn giữ phòng còn hạn hủy miễn phí. Đơn đã xác nhận hủy miễn phí đến 24 giờ trước nhận phòng, sau đó ghi nhận phí 20% đến mốc nhận phòng 14:00 giờ Việt Nam. Cấu hình qua `BOOKING_FREE_CANCELLATION_HOURS`, `BOOKING_LATE_CANCELLATION_PERCENT` và `BOOKING_CHECK_IN_TIME`. Thu và hoàn tiền thuộc module 5.
- ✅ Khách, lễ tân và admin đổi ngày theo quyền truy cập đặt phòng. Đơn đã xác nhận giữ nguyên số đêm và tổng tiền, đổi trước hạn hủy miễn phí. Đơn đang giữ phòng còn hạn có thể đổi số đêm và tính lại giá trước khi có giao dịch chờ thanh toán hoặc đã thanh toán.
- ✅ Kiểm thử HTTP với Testcontainers và Playwright Chromium chạy sau mỗi PR được merge. Workflow cũng hỗ trợ chạy thủ công.

## Module 5: Thanh toán (Payment / VNPay)
- ✅ Trang quay về xác minh chữ ký và hiển thị trạng thái đã lưu. IPN xác nhận đơn, kiểm tra số tiền và xử lý callback lặp.
- ✅ Hoàn tiền VNPay theo số tiền đã thanh toán trừ phí hủy. Giao dịch đến sau khi hủy hoặc hết hạn được xếp hàng hoàn toàn phần. Admin xem và ghi nhận đối soát trên màn hình Thanh toán.
- 🟡 Đã kiểm thử với callback có chữ ký và phản hồi mô phỏng. Sandbox thật cần URL IPN HTTPS đã đăng ký với merchant. Xem [hướng dẫn VNPay và thông báo](PAYMENT_NOTIFICATION_SETUP.md).

## Module 6: Thông báo (Email / Zalo)
- ✅ Email xác nhận đặt phòng, gồm cả đặt tại quầy, và email thanh toán dùng hàng đợi lưu trong PostgreSQL, thử tối đa ba lần rồi chuyển sang Zalo. OTP gửi đồng bộ.
- ✅ Khi cấu hình Zalo hợp lệ, ứng dụng gửi qua API ZBS và chỉ ghi `ACCEPTED` khi Zalo nhận yêu cầu. Chế độ tắt và số điện thoại không hợp lệ ghi `SKIPPED`.
- ✅ Docker kiểm tra readiness của ứng dụng, PostgreSQL và Redis. SMTP được theo dõi qua kết quả gửi.
- 🟡 Nghiệm thu gửi thật cần SMTP hoạt động và, với Zalo, OA access token cùng các mẫu ZBS đã duyệt. Xem [hướng dẫn VNPay và thông báo](PAYMENT_NOTIFICATION_SETUP.md).

## Module 7: Báo cáo và quản trị (Admin)
- ✅ Dashboard, danh sách đặt phòng/thanh toán/người dùng, tạo STAFF, gán khách sạn, báo cáo công suất.
- ✅ `GET /api/reports/occupancy` thiếu tham số giờ trả 400.
- ✅ Báo cáo doanh thu theo khách sạn, tháng/quý/năm và khoảng ngày. Số đã thu và số đã hoàn lấy từ các giao dịch thành công vào ngày phát sinh theo giờ Việt Nam. Thu ròng bằng số đã thu trừ số đã hoàn. Đơn tại quầy chỉ xuất hiện trong doanh thu nếu có giao dịch được ghi nhận.
- ✅ Xuất CSV UTF-8 và PDF từ cả báo cáo công suất và doanh thu.

## Module 8: AI Assistant (✅ cốt lõi xong · 🟡 theo dõi chi phí)
- ✅ Biểu mẫu có cấu trúc dùng được không cần LLM; hội thoại tự nhiên đã cấu hình & kiểm thử thật với **DeepSeek (`deepseek-chat`)**.
- ✅ Nâng cấp Copilot: Quick-Reply Chips theo `missing`, thanh ngữ cảnh đang nhớ, Smart Fallback (vượt ngân sách / dịch ngày), Page-Aware Copilot từ `/hotels/[id]`, Executive AI Insights cho Staff/Admin, khung chat sticky + panel gợi ý trượt kiểu ChatGPT.
- ✅ Đã sửa lỗi `occupancyRatePercent` khi AI đọc báo cáo công suất từ backend.
- ⬜ Tùy chọn production: theo dõi chi phí token LLM và rate-limit theo tài khoản.

## Module 9: Desktop (Electron) và giao diện
- ✅ Vỏ Electron, cookie HttpOnly, chính sách điều hướng, cấu hình backend, PDF.
- ✅ Lint frontend đạt 0 cảnh báo. Audit hai lockfile đạt 0 mục sau khi cập nhật các dependency liên quan.
- ✅ Bộ cài thử nghiệm NSIS Windows x64 và smoke test bản đóng gói.
- 🟡 Đã có script và workflow ký Authenticode, tạo metadata cập nhật và kiểm tra nhà phát hành. Nghiệm thu bản ký và cập nhật thật cần chứng chỉ cùng kênh HTTPS. Xem [hướng dẫn Windows](WINDOWS_RELEASE.md).
- ✅ Desktop phân biệt ngoại tuyến với backend chưa sẵn sàng, cho thử lại và hiển thị hướng dẫn khi lỗi kết nối hoặc timeout.

## Module 10: Hạ tầng, tài liệu, chất lượng
- ✅ README hướng dẫn tạo admin bằng `ADMIN_EMAIL` và `ADMIN_PASSWORD`; tài liệu backend mô tả runtime và triển khai LuxStay Desktop.
- ✅ Pre-push và GitHub Actions chạy unit test của desktop, AI service và backend. Sau khi merge, CI chạy integration và E2E. Bản Windows được đóng gói và smoke test khi merge vào `main`. Workflow riêng chuẩn bị bản Windows đã ký khi có cấu hình phát hành.
- ✅ Backend từ chối JWT secret mặc định hoặc ngắn. Profile production yêu cầu SMTP giao dịch có STARTTLS; Gmail dành cho phát triển cục bộ.

## Nghiệm thu còn lại
1. Merge nhánh `fix/middleware-origin-import` qua `staging` → `main` và chạy `npm run build` để đồng bộ bản đóng gói `runtime/`.
2. Bật Docker (`docker compose up -d`) và nghiệm thu thanh toán/IPN/hoàn tiền với **VNPay Sandbox** (đã cấu hình `VNPAY_TMN_CODE=RRBCHNFR` trong `.env`; cần tunnel HTTPS nếu test IPN từ ngoài).
3. *(Tùy chọn)* Nghiệm thu **Zalo ZNS** nếu có OA access token & mẫu ZBS đã duyệt.
4. *(Tùy chọn phát hành)* Ký số Authenticode và kiểm tra 2 bản Windows cập nhật liên tiếp qua kênh HTTPS.
