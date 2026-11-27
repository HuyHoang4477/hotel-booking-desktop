# Hotel Booking Backend

Bản sao backend Spring Boot từ dự án `D:\hotel-booking`, đặt tại `backend/` trong repository desktop. Mã Java, test, migration và cấu hình ứng dụng được giữ nguyên khi sao chép.

## Công nghệ

Java 25 (LTS), Spring Boot 3.5, Maven 3.9+, PostgreSQL 16 và Redis 7.

## Cấu hình

Trên máy hiện tại, file `.env` đã được sao chép từ backend gốc để giữ cấu hình sử dụng cục bộ. Git bỏ qua file này.

Trên máy mới, tạo file môi trường từ mẫu rồi điền cấu hình:

```powershell
cd backend
Copy-Item .env.example .env
```

Đặt thông tin PostgreSQL, JWT, Gmail SMTP và VNPay theo môi trường sử dụng. `.env.example` chỉ chứa giá trị mẫu và được đưa lên Git. Không ghi giá trị thật vào file mẫu.

## Chạy bằng Docker

Dockerfile và Docker Compose đã được gộp ra thư mục gốc repository (dùng `.env` ở thư mục gốc). Chạy từ thư mục gốc:

```powershell
docker compose up -d --build
docker compose ps
```

Compose khởi động Spring Boot, PostgreSQL, Redis và AI service. Backend mặc định tại `http://localhost:8080`; desktop đã dùng địa chỉ này.

Bản gốc và bản sao dùng cùng cổng và tên container mặc định. Chỉ chạy một bộ backend tại một thời điểm nếu chưa đổi cấu hình.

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

`mvn verify` chạy kiểm thử tích hợp Testcontainers và cần Docker. Health check còn kiểm tra SMTP; nếu chưa cấu hình email, dùng endpoint danh sách khách sạn để kiểm tra API.

## Kết nối desktop

Từ thư mục gốc repository, chạy `npm start` sau khi build hoặc mở bản `.exe`. Trong ứng dụng, mở **Cài đặt kết nối** và chọn `http://localhost:8080`.

## Tài liệu

Các hướng dẫn backend gốc được sao chép vào `docs/`. Một số tài liệu mô tả cả website của dự án gốc; frontend của repository này nằm ở `../frontend`.

Không sao chép cơ sở dữ liệu, thư mục build `target`, Git history hoặc cấu hình IDE từ dự án gốc.
