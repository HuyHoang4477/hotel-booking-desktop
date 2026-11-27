# LuxStay Desktop

Ứng dụng Electron cùng backend Spring Boot trong một repository tại `D:\hotel-booking-desktop`. Backend nằm trong `backend/`; bản gốc tại `D:\hotel-booking` giữ nguyên.

## Backend trong repository

Backend đã được sao chép vào `backend/`. Thư mục này chứa Spring Boot API, test và migration; có thể clone cùng ứng dụng desktop mà không phụ thuộc đường dẫn dự án gốc.

```text
hotel-booking-desktop/
  Dockerfile          Dockerfile tổng hợp (target backend, ai-service)
  docker-compose.yml  PostgreSQL, Redis, backend và AI service
  backend/            Spring Boot, migration và test
  ai-service/         Dịch vụ AI (Python)
  electron/           Tiến trình Electron và preload
  frontend/           Giao diện Next.js
  assets/             Biểu tượng, splash và font
  scripts/            Công cụ build và đóng gói
  tests/              Kiểm tra desktop
```

Chạy toàn bộ dịch vụ server từ thư mục gốc:

```powershell
# Lần đầu: sao chép .env.example thành .env và điền cấu hình (bắt buộc AI_SERVICE_TOKEN >= 32 ký tự).
Copy-Item .env.example .env
docker compose up -d --build
docker compose ps
```

Compose khởi động `hotel-postgres` (5432), `hotel-redis` (6379), `hotel-app` (backend, 8080) và `hotel-ai` (AI service, 8091). Frontend/Electron chạy trên máy bằng `npm start`; đặt `AI_SERVICE_TOKEN` của môi trường chạy frontend trùng giá trị trong `.env`.

`.env` ở thư mục gốc chỉ dùng cho Docker Compose. `backend/.env` và `ai-service/.env` vẫn dùng khi chạy Java/Python trực tiếp. Mã nguồn dự án gốc `D:\hotel-booking` giữ nguyên.

Xem [hướng dẫn backend](backend/README.md). Chỉ chạy một bộ backend khi dùng cổng và tên container mặc định của dự án gốc.

## Đưa dự án lên Git

Repository Git cục bộ dùng nhánh `codex/desktop`. Tệp môi trường thật, dependencies, build Java/Next.js, runtime, bộ cài và hồ sơ kiểm thử được bỏ qua. File `backend/.env.example` được giữ lại làm mẫu.

Chạy các lệnh sau từ thư mục gốc sau khi kiểm tra danh sách thay đổi. Thay URL ví dụ bằng repository bạn muốn sử dụng:

```powershell
git status --short
git add .
git diff --cached --stat
git commit -m "Add desktop application and Spring Boot backend"
git remote add origin https://github.com/YOUR_ACCOUNT/YOUR_REPOSITORY.git
git push -u origin codex/desktop
```

## Chạy ứng dụng

Chạy **1 lệnh duy nhất** từ thư mục gốc để tự bật Docker (`postgres`, `redis`, `backend`, `ai-service`), tự nạp `AI_SERVICE_TOKEN` từ `.env`, tự build giao diện nếu chưa có và mở cửa sổ LuxStay Desktop:

```powershell
cd D:\hotel-booking-desktop
npm run app
```

(Dùng `npm run app:dev` nếu đang sửa code giao diện cần hot-reload; hoặc dùng `npm start` / `npm run dev` nếu Docker đã bật riêng — `scripts/launch.cjs` vẫn tự đọc `AI_SERVICE_TOKEN` từ `.env`.)

Hoặc mở `release\win-unpacked\LuxStay Desktop.exe`, hay cài bằng `release\LuxStay-Desktop-Setup-0.1.1.exe` sau khi đóng gói.

Backend mặc định là `http://localhost:8080`. Mở **Cài đặt kết nối** trong thanh bên để đổi địa chỉ rồi khởi động lại app. Cấu hình mặc định cho bộ cài ở `desktop.config.json`; cấu hình từng người dùng ở thư mục userData của Electron. Biến môi trường `HOTEL_API_URL` được ưu tiên cao nhất.

Backend phải đang chạy cùng PostgreSQL và Redis. Email OTP và VNPay cần cấu hình phía backend như website hiện tại. Máy chủ Internet phải dùng HTTPS; HTTP chỉ dành cho loopback hoặc IPv4 mạng nội bộ.

## Phát triển và đóng gói

Yêu cầu Node.js 22.16+ hoặc 24 và npm.

```powershell
npm ci
npm --prefix frontend ci
npm run dev
npm run check
npm test
npm --prefix frontend run lint
npm run build
npm start
npm run pack
npm run dist
```

- `dev`: Electron tự chạy Next.js development server trên loopback và cổng trống.
- `build`: build Next.js production và chuẩn bị `runtime`.
- `pack`: build thư mục chạy độc lập trong `release/win-unpacked`.
- `dist`: tạo bộ cài Windows x64 NSIS.
- `node tests/smoke.cjs`: kiểm tra Electron thật với backend giả lập, không truy cập hay ghi dữ liệu backend thật.
- `node tests/smoke.cjs --packaged`: kiểm tra bản đóng gói.
- Nếu môi trường npm bỏ qua lifecycle scripts của Electron, chạy `node node_modules/electron/install.js` trước khi mở app.

## Chức năng

- Khách: đăng ký/OTP, đăng nhập, tìm phòng, giữ phòng, VNPay, lịch đặt cá nhân và hủy theo quy tắc backend.
- Nhân viên: dashboard, danh sách đặt phòng, walk-in, check-in/out, trạng thái phòng.
- Quản trị: dashboard, khách sạn, loại phòng, phòng, tài khoản, phân công, giao dịch và báo cáo.
- Desktop: điều hướng theo vai trò, menu, ghi nhớ kích thước cửa sổ, một phiên ứng dụng, in và lưu PDF trang hiện tại, màn hình trạng thái backend và cấu hình kết nối.
- VNPay mở trong trình duyệt mặc định; trạng thái chính thức tiếp tục lấy từ backend sau IPN.
- Giao diện được đóng gói cục bộ. Các nghiệp vụ vẫn cần kết nối backend; không có đặt phòng ngoại tuyến.

## Kiến trúc

```text
Electron (main + preload cách ly)
  -> Next.js standalone chạy trên 127.0.0.1:cổng-trống
      -> Spring Boot backend hiện có
          -> PostgreSQL / Redis / SMTP / VNPay
```

Không cần cài Java, Node.js hay Docker trên máy khách khi dùng bản đóng gói. Không đóng gói backend hoặc cơ sở dữ liệu vào app.

Mỗi lần chạy tạo khóa ngẫu nhiên cho giao tiếp loopback. Electron gắn khóa vào request nội bộ; middleware từ chối request không có khóa. Cookie phiên là HttpOnly, SameSite=Lax; chỉ bỏ Secure trong runtime loopback của desktop. Mọi quyền dữ liệu vẫn được backend xác thực.

Preload chỉ cung cấp các thao tác cụ thể: thông tin ứng dụng, đổi backend, khởi động lại, in, lưu PDF, mở VNPay. Renderer không có Node.js, sandbox và context isolation được bật, quyền thiết bị bị từ chối, điều hướng ngoài ứng dụng bị chặn. Không chia sẻ token sang trình duyệt thanh toán.

## Giới hạn phát hành

Bản 0.1.1 chưa có chữ ký số Windows và tự cập nhật. PDF là bản in trang hiện tại, không phải hóa đơn điện tử. Cần kiểm thử nghiệm thu với backend thật và VNPay Sandbox trước khi sử dụng vận hành.

Frontend được sao chép từ dự án web rồi điều chỉnh riêng; các thay đổi tương lai giữa hai giao diện cần đồng bộ có chủ đích. Chỉ frontend desktop được nâng lên Next.js 15 và React 19; backend và website gốc giữ nguyên.

## Font giao diện

Bản 0.1.1 đóng gói Noto Sans cho nội dung và Noto Serif cho tiêu đề, gồm các tập ký tự Latin, Latin mở rộng và tiếng Việt. Font được phục vụ cục bộ, không cần Google Fonts hay cài font trên máy khách. Chạy build sẽ tự chuẩn bị font qua scripts/sync-fonts.cjs. Các giấy phép OFL được giữ kèm trong thư mục fonts.

## Trợ lý LuxStay

Trang **Trợ lý LuxStay** trong thanh bên (`/desktop/assistant`) hỗ trợ tìm/so sánh phòng, FAQ, công việc lễ tân theo khách sạn được phân công và báo cáo quản trị. Dịch vụ riêng ở [ai-service](ai-service/README.md).

Tạo `ai-service/.env` từ mẫu rồi chạy `python -m ai_service` tại thư mục `ai-service` trong terminal riêng. Điền key/model để bật hội thoại; biểu mẫu tra cứu vẫn dùng được khi chưa có LLM. Frontend mặc định gọi loopback 8091 từ server. Nếu bật token nội bộ, đặt cùng `AI_SERVICE_TOKEN` trong môi trường frontend/Electron. Backend của service phải trùng backend ứng dụng.

Dùng `npm run build` rồi `npm start` để chạy runtime mới; bộ cài cũ cần đóng gói lại riêng. Dữ liệu riêng được Spring Boot xác thực bằng JWT gốc. AI không tự đặt/hủy/thanh toán. Doanh thu hiện là tổng giá trị booking theo quy tắc backend, chưa phải đối soát thanh toán.
