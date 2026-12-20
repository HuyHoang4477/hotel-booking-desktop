# LuxHotel Desktop

LuxHotel Desktop dùng Electron và Next.js cho giao diện, Spring Boot 3.5 (Java 25) cho nghiệp vụ và PostgreSQL 16 / Redis 7 cho dữ liệu, kèm dịch vụ Trợ lý AI Python (DeepSeek / OpenAI-compatible). Docker Compose chạy backend và các dịch vụ hỗ trợ. Máy khách cài LuxHotel có thể kết nối tới một backend đã triển khai.

## Cấu trúc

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
# Lần đầu: sao chép mẫu rồi điền cấu hình theo các bước bên dưới.
Copy-Item .env.example .env
```

Compose khởi động PostgreSQL, Redis, backend ở cổng 8080 và AI service ở cổng 8091. Tạo khóa JWT riêng cho môi trường bằng lệnh sau rồi lưu vào `JWT_SECRET` trong `.env`:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Để tạo quản trị viên đầu tiên, điền `ADMIN_EMAIL` và `ADMIN_PASSWORD` (ít nhất 8 ký tự) trước khi khởi động backend. Backend tạo tài khoản lúc khởi động nếu email đó chưa tồn tại. Khi chạy Maven trực tiếp, đặt các biến này trong `backend/.env`.

Dùng cùng giá trị `AI_SERVICE_TOKEN` (ít nhất 32 ký tự) cho AI service và môi trường chạy Electron. Sau khi điền cấu hình, chạy:

```powershell
docker compose up -d --build
docker compose ps
```

Xem [hướng dẫn backend](backend/README.md) và [hướng dẫn VNPay và thông báo](docs/PAYMENT_NOTIFICATION_SETUP.md).

## Chạy ứng dụng

Chạy **1 lệnh duy nhất** từ thư mục gốc để tự bật Docker (`postgres`, `redis`, `backend`, `ai-service`), tự nạp `AI_SERVICE_TOKEN` từ `.env`, tự build giao diện nếu chưa có và mở cửa sổ LuxStay Desktop:

```powershell
npm run app
```

(Dùng `npm run app:dev` nếu đang sửa code giao diện cần hot-reload; hoặc dùng `npm start` / `npm run dev` nếu Docker đã bật riêng — `scripts/launch.cjs` vẫn tự đọc `AI_SERVICE_TOKEN` từ `.env`.)

Hoặc mở `release\win-unpacked\LuxStay Desktop.exe`, hay cài bằng `release\LuxStay-Desktop-Setup-0.1.1.exe` sau khi đóng gói.

Backend mặc định là `http://localhost:8080`. Mở **Cài đặt kết nối** trong thanh bên để đổi địa chỉ rồi khởi động lại app. Cấu hình mặc định cho bộ cài ở `desktop.config.json`; cấu hình từng người dùng ở thư mục userData của Electron. Biến môi trường `HOTEL_API_URL` được ưu tiên cao nhất.

Backend phải đang chạy cùng PostgreSQL và Redis. Email OTP và VNPay cần cấu hình phía backend. Máy chủ Internet phải dùng HTTPS; HTTP chỉ dành cho loopback hoặc IPv4 mạng nội bộ.

## Phát triển và đóng gói

Yêu cầu Node.js 24 và npm. Windows x64 dùng để đóng gói và chạy smoke test Electron.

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

## Phát hành Windows và CI

`npm run dist` tạo bộ cài thử nghiệm trong `release/`. `npm run dist:signed` yêu cầu chứng chỉ ký mã Windows, tên nhà phát hành và URL HTTPS của kênh cập nhật. Quy trình ký, xác minh và công bố tệp cập nhật được mô tả trong [hướng dẫn phát hành Windows](docs/WINDOWS_RELEASE.md).

## Kiểm thử và CI

- **Trước khi push** chạy `npm run hooks:install` một lần cho mỗi bản clone để bật pre-push. Hook chạy `npm run test:unit` và dừng push nếu bất kỳ bộ unit test nào lỗi. Lệnh chạy độc lập và cần Node.js 24, Java 25, Maven và Python trên PATH.
- **Khi push lên nhánh** GitHub Actions chạy lại unit test cho Electron, backend và AI service.
- **Sau khi merge PR** GitHub Actions chạy `mvn verify` với Testcontainers và Playwright Chromium. Khi đích merge là `main`, CI cũng chạy lint, typecheck, audit, kiểm tra mã AI và smoke test bản Windows đóng gói.

Nếu Maven nằm trong IDE, dùng `git config --local luxstay.mavenBin "<đường dẫn thư mục bin của Maven>"` để hook tìm Maven trong bản clone đó.

Để chạy Playwright cục bộ, bật Docker Compose v2 và chạy:

```powershell
npm ci
npm --prefix frontend ci
mvn --batch-mode -f backend/pom.xml package -DskipTests
npx playwright install --only-shell chromium
npm run test:e2e
```

Mỗi lần chạy có PostgreSQL, Redis và tài khoản thử riêng. Playwright khởi động Spring Boot và Next.js trên loopback, rồi xác minh tìm/giữ/đổi/hủy phòng, đặt tại quầy và nhận/trả phòng, phân quyền cùng xuất CSV. Kết quả nằm trong `verification/playwright/` và được lưu làm artifact trên GitHub Actions. Dùng `npm run test:e2e -- --grep staff` để chạy riêng ca lễ tân.

Giao diện hiển thị theo dõi kết nối và nút thử lại khi backend ngoại tuyến hoặc chưa sẵn sàng. Các nghiệp vụ cần backend hoạt động.

## Font giao diện

Bản 0.1.1 đóng gói Noto Sans cho nội dung và Noto Serif cho tiêu đề, gồm các tập ký tự Latin, Latin mở rộng và tiếng Việt. Font được phục vụ cục bộ, không cần Google Fonts hay cài font trên máy khách. Chạy build sẽ tự chuẩn bị font qua scripts/sync-fonts.cjs. Các giấy phép OFL được giữ kèm trong thư mục fonts.

## Trợ lý LuxStay

Trang **Trợ lý LuxStay** trong thanh bên (`/desktop/assistant`) hỗ trợ tìm/so sánh phòng, FAQ, công việc lễ tân theo khách sạn được phân công và báo cáo quản trị. Dịch vụ riêng ở [ai-service](ai-service/README.md).

Tạo `ai-service/.env` từ mẫu rồi chạy `python -m ai_service` tại thư mục `ai-service` trong terminal riêng. Điền key/model để bật hội thoại; biểu mẫu tra cứu vẫn dùng được khi chưa có LLM. Frontend mặc định gọi loopback 8091 từ server. Nếu bật token nội bộ, đặt cùng `AI_SERVICE_TOKEN` trong môi trường frontend/Electron. Backend của service phải trùng backend ứng dụng.

Dùng `npm run build` rồi `npm start` để chạy runtime mới; bộ cài cũ cần đóng gói lại riêng. Dữ liệu riêng được Spring Boot xác thực bằng JWT gốc. AI không tự đặt/hủy/thanh toán. Doanh thu hiện là tổng giá trị booking theo quy tắc backend, chưa phải đối soát thanh toán.
