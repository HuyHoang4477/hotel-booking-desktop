# Backend LuxStay Desktop

Spring Boot cung cấp API cho LuxStay Desktop và AI service. Thư mục này chứa mã nghiệp vụ, migration Flyway, kiểm thử và cấu hình backend.

## Công nghệ

Java 25 (LTS), Spring Boot 3.5, Maven 3.9+, PostgreSQL 16 và Redis 7.

## Cấu hình

Tạo file môi trường từ mẫu dành cho Maven trực tiếp:

```powershell
cd backend
Copy-Item .env.example .env
```

Đặt thông tin PostgreSQL, Redis, JWT, SMTP và VNPay theo môi trường sử dụng. Backend yêu cầu khóa `JWT_SECRET` ngẫu nhiên tối thiểu 32 byte. Dùng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` để sinh khóa. Khi đổi khóa, các phiên đang dùng cần đăng nhập lại sau khi backend khởi động.

Điền `ADMIN_EMAIL` và `ADMIN_PASSWORD` (ít nhất 8 ký tự) để tạo admin lần đầu. Docker dùng file `.env` ở gốc repo. Profile `production` yêu cầu `SMTP_HOST`, `SMTP_USERNAME` và `SMTP_PASSWORD` của dịch vụ email giao dịch có STARTTLS. Gmail SMTP dành cho phát triển cục bộ.

## Chạy bằng Docker

Dockerfile và Docker Compose dùng `.env` ở thư mục gốc repository. Chạy từ thư mục gốc:

```powershell
docker compose up -d --build
docker compose ps
```

Compose khởi động Spring Boot, PostgreSQL, Redis và AI service. Backend mặc định tại `http://localhost:8080`; desktop đã dùng địa chỉ này.

## Chạy Java trực tiếp

Chuẩn bị JDK 25, Maven 3.9+ và Docker. Đảm bảo container `hotel-app` không chiếm cổng 8080, sau đó chạy:

```powershell
# tại thư mục gốc repository
docker compose up -d --wait postgres redis
cd backend
mvn spring-boot:run
```

Ứng dụng đọc file `.env` từ thư mục làm việc hiện tại, vì vậy cần chạy Maven trong thư mục `backend`.

## Kiểm tra

```powershell
Invoke-WebRequest -Uri http://localhost:8080/api/hotels -UseBasicParsing
mvn test
mvn verify
```

`mvn verify` chạy kiểm thử tích hợp Testcontainers và cần Docker. Dùng `/actuator/health/readiness` để kiểm tra ứng dụng, PostgreSQL và Redis. Xem [hướng dẫn VNPay và thông báo](../docs/PAYMENT_NOTIFICATION_SETUP.md) để cấu hình sandbox, SMTP và Zalo.

## Kết nối desktop

Từ thư mục gốc repository, chạy `npm start` sau khi build hoặc mở bản `.exe`. Trong ứng dụng, mở **Cài đặt kết nối** và chọn `http://localhost:8080`.

## Tài liệu

- [Triển khai backend cho LuxStay Desktop](docs/SAFE_DEPLOYMENT.md)
- [Kiểm thử backend](docs/BACKEND_TESTING_AND_LEARNING.md)
- [Giải thích kiến trúc và nghiệp vụ](docs/BACKEND_THEORY_GUIDE.md)
- [Kết quả đo hiệu năng lịch sử](docs/PERFORMANCE_REPORT.md)
