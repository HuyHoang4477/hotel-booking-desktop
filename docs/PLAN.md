# Kế hoạch hoàn thiện LuxStay Desktop (theo module)

Cập nhật: 24/11/2026. Trạng thái: ✅ xong · 🟡 một phần · ⬜ chưa làm. Mỗi module có thể làm độc lập, theo thứ tự trong mục "Lộ trình".
Tình trạng chi tiết xem [PROJECT_STATUS.md](PROJECT_STATUS.md); cấu hình email xem [OTP_EMAIL_SETUP.md](OTP_EMAIL_SETUP.md); test tay xem [TEST_CHECKLIST.md](TEST_CHECKLIST.md).

## Giai đoạn 0: nền tảng để test được (đã xong)

| # | Việc | Trạng thái | Ghi chú |
|---|---|---|---|
| 0.1 | Tạo ADMIN đầu tiên | ✅ | `ADMIN_EMAIL`, `ADMIN_PASSWORD` trong `backend/.env`; `AdminBootstrap` tạo khi khởi động nếu chưa có |
| 0.2 | Quên / đặt lại mật khẩu | ✅ | `POST /api/auth/password/forgot`, `/reset`; trang `/forgot-password`, `/reset-password`; có test |
| 0.3 | Sửa lỗi OTP gửi mail giả | ✅ | Gửi đồng bộ, báo 503 khi lỗi |
| 0.4 | Sửa 403 với mọi request có token | ✅ | Bộ lọc JWT gặp `LazyInitializationException` khi đọc role. Đã nạp sẵn role bằng `@EntityGraph`. **Trước đó không tài khoản nào gọi được API cần đăng nhập.** |
| 0.5 | Test tay 3 luồng GUEST/STAFF/ADMIN | 🟡 | API admin đã kiểm tra; còn thao tác giao diện, xem checklist |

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
- ⬜ Upload ảnh khách sạn (hiện chỉ nhập URL).
- ⬜ Xóa mềm / chặn xóa khi còn đặt phòng liên quan (cần kiểm tra).
- Xong khi: admin quản lý đầy đủ không cần SQL.

## Module 3: Tồn phòng và tìm kiếm (Availability)
- ✅ Tìm phòng trống theo ngày; bảng tồn 365 ngày.
- ⬜ Job gia hạn tồn phòng khi qua ngày (kiểm tra `init-horizon-days`).
- ⬜ Lọc nâng cao: giá, tiện nghi, sức chứa.

## Module 4: Đặt phòng (Booking)
- ✅ Giữ phòng, hủy, check-in, check-out, walk-in, tự nhả phòng hết hạn, chống đặt trùng.
- ⬜ Quy tắc hủy (phí, hạn chót).
- ⬜ Sửa / đổi ngày đặt phòng.
- ⬜ Test tích hợp end-to-end với Testcontainers (`mvn verify`) chạy định kỳ.

## Module 5: Thanh toán (Payment / VNPay)
- 🟡 Mã xong, **chưa thử sandbox thật**.
- ⬜ Cấu hình sandbox (`VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`), `VNPAY_RETURN_URL` trỏ về app.
- ⬜ IPN cần địa chỉ public hoặc tunnel khi thử.
- ⬜ Hoàn tiền khi hủy.
- Xong khi: thanh toán sandbox thành công đổi booking sang CONFIRMED và gửi email.

## Module 6: Thông báo (Email / Zalo)
- ✅ Email xác nhận đặt phòng, thanh toán, OTP.
- ⬜ Zalo: đang giả lập và ghi `SENT` dù không gửi. Quyết định làm thật hoặc bỏ; ít nhất ghi trạng thái đúng.
- ⬜ Retry và fallback kênh khi gửi thất bại.
- ⬜ Healthcheck Docker: tách `mail` khỏi health để container không `unhealthy` khi SMTP lỗi.

## Module 7: Báo cáo và quản trị (Admin)
- ✅ Dashboard, danh sách đặt phòng/thanh toán/người dùng, tạo STAFF, gán khách sạn, báo cáo công suất.
- ✅ `GET /api/reports/occupancy` thiếu tham số giờ trả 400.
- ⬜ Báo cáo doanh thu, xuất CSV/PDF.

## Module 8: AI Assistant
- 🟡 Biểu mẫu có cấu trúc dùng được không cần LLM; hội thoại tự nhiên cần `LLM_API_KEY`, `LLM_MODEL`.
- ⬜ Chọn provider và kiểm thử; theo dõi chi phí và giới hạn.

## Module 9: Desktop (Electron) và giao diện
- ✅ Vỏ Electron, cookie HttpOnly, chính sách điều hướng, cấu hình backend, PDF.
- ⬜ Dọn 19 cảnh báo lint; xử lý 9 lỗ hổng `npm audit` (không dùng `audit fix` mù).
- ⬜ Đóng gói bộ cài, ký số, tự cập nhật.
- ⬜ Trạng thái ngoại tuyến và thông báo lỗi thân thiện (hiện nhiều chỗ hiện "Da xay ra loi he thong").

## Module 10: Hạ tầng, tài liệu, chất lượng
- ⬜ README: bỏ nhắc nhánh `codex/desktop`, thêm hướng dẫn `ADMIN_EMAIL`.
- ⬜ `backend/docs` còn mô tả website gốc.
- ⬜ CI (build + test) khi có remote.
- ⬜ Đổi `JWT_SECRET` khác mặc định; không dùng Gmail SMTP cho production.

## Lộ trình đề xuất
1. **Hoàn tất 0.5:** test tay theo checklist, sửa lỗi nảy sinh.
2. **Module 5:** VNPay sandbox (giá trị nghiệp vụ lớn nhất còn lại).
3. **Module 4 và 5:** quy tắc hủy và hoàn tiền.
4. **Module 6:** Zalo và healthcheck.
5. **Module 1, 2, 7:** hồ sơ, upload ảnh, báo cáo doanh thu.
6. **Module 9, 10:** dọn lint/audit, đóng gói, tài liệu.
