# Kiểm tra LuxStay Desktop 0.1.1

Ngày kiểm tra: 17/11/2026.

| Kiểm tra | Kết quả |
| --- | --- |
| Cú pháp Electron và TypeScript | Đạt |
| Build Next.js production và chuẩn bị standalone runtime | Đạt |
| Lint | 0 lỗi; 19 cảnh báo trong giao diện được tái sử dụng (hook dependency, img, biến/type) |
| Kiểm tra policy backend URL, VNPay URL, điều hướng | 3/3 đạt |
| npm audit --omit=dev --audit-level=high (frontend) | 0 vulnerabilities |
| Bộ cài NSIS Windows x64 | Đã tạo |
| Runtime và thư viện bắt buộc trong bản đóng gói | Đạt qua afterPack hook |
| Chạy bản .exe đóng gói với backend giả lập | Đạt |
| Đăng nhập GUEST / STAFF / ADMIN và hiển thị trang tương ứng | Đạt với backend giả lập |
| Cookie HttpOnly, refresh phiên, đăng xuất | Đạt với backend giả lập |
| Chặn truy cập loopback không có khóa ứng dụng | Đạt |
| Renderer không truy cập Node.js require | Đạt |
| Tạo PDF bằng Electron | Đạt |
| GUI Windows: trang chủ, điều hướng đến cấu hình, địa chỉ mặc định | Đã kiểm tra trực tiếp |
| Trạng thái khi backend chưa chạy | Hiển thị cảnh báo và hướng dẫn cấu hình |

Báo cáo kiểm thử máy đọc được ở `verification/smoke.json`. Backend giả lập chỉ chạy trong kiểm thử và sử dụng thư mục hồ sơ riêng; không ghi dữ liệu vào backend thật.

Chưa kiểm thử luồng nghiệp vụ đầy đủ với Spring Boot đang chạy, email OTP thật, giao dịch VNPay Sandbox hoặc cài đặt/gỡ cài đặt trên máy Windows sạch. Backend mặc định `http://localhost:8080` chưa lắng nghe lúc kiểm tra giao diện.

Bộ cài chưa có chữ ký số. Bản 0.1.1 chưa có tự cập nhật và xử lý đặt phòng ngoại tuyến. PDF là bản in trang hiện tại.

## Tệp bàn giao

- `release/LuxStay-Desktop-Setup-0.1.1.exe`: bộ cài.
- `release/win-unpacked/LuxStay Desktop.exe`: chạy trực tiếp, cần giữ nguyên toàn bộ thư mục win-unpacked.
- `README.md`: hướng dẫn chạy, cấu hình và phát triển.

Dự án `D:\hotel-booking` không bị chỉnh sửa; tất cả mã nguồn desktop nằm tại `D:\hotel-booking-desktop`.

## Cập nhật font 0.1.1

- Đóng gói Noto Sans / Noto Serif cục bộ, gồm các tập ký tự Latin, Latin mở rộng và tiếng Việt.
- Đã đối chiếu trực tiếp trang chủ, tiêu đề kết nối máy chủ và biểu mẫu đăng nhập.
- Bỏ khoảng cách chữ âm ở tiêu đề; tăng cỡ chữ các nhãn nhỏ.
- Backend gốc giữ nguyên.
