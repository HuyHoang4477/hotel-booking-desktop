# Phát hành LuxStay Desktop cho Windows

## Bộ cài thử nghiệm

Chạy `npm ci`, `npm --prefix frontend ci`, rồi `npm run dist` bằng Node.js 24 trên Windows x64. Bộ cài NSIS nằm ở `release/LuxStay-Desktop-Setup-<version>.exe`. Chạy `node tests/smoke.cjs --packaged` để kiểm tra bản đóng gói với backend mô phỏng.

## Bản phát hành có chữ ký

Đặt các biến dưới đây qua môi trường bảo mật hoặc GitHub Environment `windows-release`:

| Biến | Giá trị |
| --- | --- |
| `WIN_CSC_LINK` | Chứng chỉ Authenticode PFX hợp lệ, có thể cung cấp dạng Base64 |
| `WIN_CSC_KEY_PASSWORD` | Mật khẩu PFX |
| `LUXSTAY_WINDOWS_PUBLISHER` | Tên publisher khớp với chứng chỉ ký |
| `LUXSTAY_UPDATE_URL` | URL HTTPS công khai của thư mục tệp cập nhật |

Chạy `npm run dist:signed` hoặc workflow **Signed Windows release** bằng tay. Quy trình yêu cầu ký thành công và tạo bộ cài, tệp `.blockmap` cùng `latest.yml` trong `release/signed/`. Workflow kiểm tra Authenticode của cả bộ cài và tệp chạy trước khi lưu artifact. [Hướng dẫn ký mã Windows của electron-builder](https://www.electron.build/v26/docs/features/code-signing/)

Giữ phiên bản trong `package.json` tăng dần. Đưa bộ cài và `.blockmap` lên `LUXSTAY_UPDATE_URL` trước, sau đó công bố `latest.yml` để khách đang chạy bản cũ có thể tìm thấy đủ tệp. Không đưa PFX hoặc mật khẩu lên máy chủ cập nhật. Workflow lưu artifact để xác minh trước khi công bố.

Ứng dụng đã cài từ bản ký sẽ kiểm tra cập nhật khi mở và định kỳ. Có thể kiểm tra qua **Trợ giúp → Kiểm tra cập nhật**. Electron xác thực chữ ký nhà phát hành của bản tải xuống. Ứng dụng yêu cầu người dùng chọn thời điểm cài và khởi động lại. Kiểm tra nghiệm thu bằng hai bản ký liên tiếp trên cùng kênh HTTPS.

## Điều kiện để nghiệm thu

Cần chứng chỉ ký Windows phù hợp và kênh HTTPS của nhà phát hành để xác nhận chuỗi ký số và cài tự cập nhật thực tế. Bộ cài thử nghiệm chạy được khi chưa có hai cấu hình này.
