# Checklist test tay LuxHotel Desktop

> Xem thêm bản checklist rút gọn kèm kịch bản demo 3 vai trò tại [DEMO_CHECKLIST_AND_SCENARIO.md](DEMO_CHECKLIST_AND_SCENARIO.md).

Chạy backend (`docker compose up -d` trong `backend/`), rồi mở app bằng `npm start` hoặc `npm run dev`. **Giao diện chỉ mở được trong cửa sổ Electron**; Electron dùng cổng ngẫu nhiên và khóa riêng nên trình duyệt ngoài không vào được.

Tài khoản ADMIN: `ADMIN_EMAIL` và `ADMIN_PASSWORD` trong `backend/.env` (do script tạo, đổi mật khẩu sau lần đầu).
Điều kiện: `(Invoke-RestMethod http://localhost:8080/actuator/health).components.mail.status` là `UP` (xem OTP_EMAIL_SETUP.md).

Ghi kết quả vào cột cuối: ✅ đạt / ❌ lỗi (mô tả) .

## A. Khách (GUEST)
| # | Bước | Kỳ vọng | KQ |
|---|---|---|---|
| A1 | Trang chủ, tìm khách sạn | Hiện danh sách khách sạn mẫu | |
| A2 | Đăng ký email thật | Nhận mail OTP trong vài giây | |
| A3 | Nhập OTP sai | Báo sai OTP và số lần còn lại | |
| A4 | Nhập OTP đúng | "Xác thực thành công", chuyển về đăng nhập | |
| A5 | Đăng nhập | Vào được, thanh bên hiện tên | |
| A6 | Quên mật khẩu → OTP → đặt mật khẩu mới → đăng nhập | Đăng nhập được bằng mật khẩu mới | |
| A7 | Tìm phòng theo ngày, xem chi tiết khách sạn | Có giá và số phòng trống | |
| A8 | Giữ phòng | Có đồng hồ đếm ngược; phòng trống giảm | |
| A9 | Để hết hạn giữ phòng | Booking EXPIRED, phòng trả lại | |
| A10 | Thanh toán VNPay sandbox | Booking CONFIRMED, có mail xác nhận (cần sandbox) | |
| A11 | Hủy đặt phòng | Trạng thái CANCELLED | |
| A12 | "Đặt phòng của tôi" | Hiện đúng danh sách | |
| A14 | Tài khoản của tôi: sửa họ tên, số điện thoại | Lưu được; tải lại vẫn giữ | |
| A15 | Đổi mật khẩu (sai mật khẩu cũ / trùng mật khẩu cũ / thành công) | Báo lỗi đúng; thành công thì vẫn đăng nhập ở cửa sổ này | |
| A16 | Đăng nhập sai 5 lần liên tiếp | Lần 6 báo "thử lại sau 15 phút" dù đúng mật khẩu | |
| A13 | Đăng xuất, mở lại `/staff`, `/admin` | Bị chuyển về đăng nhập | |

## B. Quản trị (ADMIN)
| # | Bước | Kỳ vọng | KQ |
|---|---|---|---|
| B1 | Đăng nhập ADMIN | Vào `/admin`, thấy dashboard | |
| B2 | Người dùng → tạo STAFF | Tài khoản ACTIVE ngay, không cần OTP | |
| B3 | Gán khách sạn cho STAFF | Lưu thành công | |
| B4 | Khóa / mở khóa một tài khoản | Tài khoản bị khóa không đăng nhập được | |
| B5 | Khách sạn / loại phòng / phòng: thêm, sửa | Thay đổi hiện ở trang khách | |
| B6 | Đặt phòng, thanh toán | Danh sách đúng | |
| B7 | Báo cáo công suất | Có số liệu theo khoảng ngày | |
| B8 | Khách đăng nhập thử vào `/admin` | Bị chặn | |
| B9 | Báo cáo doanh thu, chọn khách sạn, kỳ và khoảng ngày | Đã thu, đã hoàn và thu ròng khớp giao dịch thành công theo ngày Việt Nam | |
| B10 | Xuất CSV và PDF cho từng loại báo cáo | Mở được tệp, đúng khách sạn, kỳ, khoảng ngày và số liệu | |

## C. Lễ tân (STAFF)
| # | Bước | Kỳ vọng | KQ |
|---|---|---|---|
| C1 | Đăng nhập STAFF vừa tạo | Vào `/staff` | |
| C2 | Tạo đơn tại quầy bằng email tài khoản khách | Đơn được xác nhận, tồn phòng giảm, thông báo xác nhận vào hàng đợi | |
| C3 | Check-in một booking | Trạng thái CHECKED_IN | |
| C4 | Check-out | Trạng thái CHECKED_OUT | |
| C5 | Đổi trạng thái phòng | Cập nhật | |
| C6 | Thử thao tác khách sạn khác được gán | Bị từ chối | |

## D. Desktop
| # | Bước | Kỳ vọng | KQ |
|---|---|---|---|
| D1 | Cài đặt kết nối đổi địa chỉ backend | Cần khởi động lại, rồi dùng địa chỉ mới | |
| D2 | Tắt backend | Hiện cảnh báo, không treo | |
| D3 | Xuất PDF trang hiện tại | Tạo được file | |
| D4 | Trợ lý AI (biểu mẫu) | Trả kết quả từ dữ liệu thật | |

## Kiểm tra nhanh bằng API (đã chạy ngày 24/11/2026)
| Kiểm tra | KQ |
|---|---|
| Admin đăng nhập, `GET /api/auth/me` | ✅ 200 |
| `GET /api/admin/users`, `/dashboard/summary`, `/admin/bookings`, `/admin/payments` | ✅ 200 |
| `POST /password/forgot` email không tồn tại | ✅ 200 (không lộ thông tin) |
| `POST /password/reset` OTP sai / OTP dùng lại | ✅ 400 |
| `POST /password/reset` OTP đúng | ✅ 200, đăng nhập lại được |
| `GET /api/reports/occupancy` thiếu tham số | ✅ 400 |
| Module 1: sửa hồ sơ, đổi mật khẩu, token cũ bị thu hồi (access 403, refresh 401), khóa sau 5 lần sai (429) | ✅ |
| `mvn test` | ✅ 81 test đạt |

Smoke test Electron với backend mô phỏng đã kiểm tra đăng nhập ba vai trò, đặt tại quầy bằng email, xuất CSV, kết xuất PDF và phục hồi kết nối. Các cột kết quả ở trên dành cho nghiệm thu giao diện với backend triển khai.
