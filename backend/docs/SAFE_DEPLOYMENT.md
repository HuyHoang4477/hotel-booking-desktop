# Triển khai backend LuxStay Desktop

Cập nhật ngày 02/12/2026. Profile `production` áp dụng cấu hình khởi động và SMTP của bản triển khai.

## 1. Những điểm cần xử lý trước khi public

- Compose hiện publish PostgreSQL 5432, Redis 6379 và app 8080 ra mọi interface. Production phải bỏ publish DB/Redis, chỉ cho container trong private network truy cập. Nếu quản trị qua SSH tunnel thì bind loopback, không bind 0.0.0.0.
- Backend yêu cầu `JWT_SECRET` riêng, tối thiểu 32 byte, kể cả khi chạy cục bộ. Dùng tài khoản PostgreSQL dành riêng cho tiến trình backend.
- Profile `production` công bố health với thông tin tối thiểu. Proxy chỉ công bố readiness khi chính sách truy cập cần endpoint này.
- VNPay đang cấu hình URL Sandbox. Muốn thanh toán thật cần merchant production, override URL gateway đúng môi trường, IPN HTTPS và kiểm thử đối soát/hoàn tiền. Không đổi mỗi secret rồi giả định Sandbox trở thành production.
- Production Dockerfile bỏ qua test khi build. Pipeline phải chạy mvn verify trước khi tạo image.
- Dự án chưa chứng minh đầy đủ refresh rotation, OTP nguyên tử, rate limiting, callback muộn và mọi API authorization. Kiểm thử các phần này trước khi nhận khách/thanh toán thật.
- Kiểm tra cập nhật bảo mật của phiên bản Java/Spring/Next và dependency trước release; build xanh không chứng minh không có lỗ hổng.

## 2. Mô hình triển khai ban đầu

```text
LuxStay Desktop (Electron + Next.js loopback) -> HTTPS reverse proxy -> Spring Boot
VNPay -> HTTPS /api/payments/vnpay/ipn -> Spring Boot
Spring Boot -> PostgreSQL, Redis và SMTP giao dịch
```

Chỉ public 80/443. SSH giới hạn IP hoặc VPN. Không công khai Docker socket, Redis, DB, cổng dev hoặc endpoint debug. Với Docker, kiểm tra port publishing thực tế; không chỉ dựa vào firewall host. [Docker: publishing ports](https://docs.docker.com/get-started/docker-concepts/running-containers/publishing-ports/).

Một VPS có thể phù hợp giai đoạn thử nghiệm; chưa có benchmark máy đích để chọn chắc chắn CPU/RAM hay số khách tối đa. Tách DB/managed DB khi cần tăng độ tin cậy. Compose một host không phải HA.

## 3. Chuẩn bị release

1. Chọn commit/tag cụ thể; ghi version vào báo cáo triển khai.
2. Chạy mvn verify trên CI có Docker. Kiểm tra report, không bỏ qua integration test.
3. Dùng hai lockfile npm qua `npm ci` và `npm --prefix frontend ci`. Chạy CI và tạo bộ cài theo [hướng dẫn phát hành Windows](../../docs/WINDOWS_RELEASE.md).
4. Scan dependency, image và secret; rà soát kết quả thay vì tự chạy audit fix --force.
5. Build image một lần, tag theo commit và lưu digest. Triển khai đúng image đã test, giữ image cũ để rollback.
6. Chuẩn bị staging riêng, DB/secret/domain riêng, không dùng dữ liệu cá nhân thật và không gửi email hàng loạt tới khách.

## 4. Cấu hình production

Ví dụ biến môi trường cần thiết (điền bằng secret manager hoặc file chỉ người vận hành đọc được):

```dotenv
SPRING_PROFILES_ACTIVE=production
SPRING_DATASOURCE_URL=jdbc:postgresql://postgres:5432/hotel_booking
SPRING_DATASOURCE_USERNAME=hotel_app
SPRING_DATASOURCE_PASSWORD=<runtime-db-secret>
SPRING_DATA_REDIS_HOST=redis
SPRING_DATA_REDIS_PORT=6379
JWT_SECRET=<random-secret-at-least-32-bytes>
SMTP_HOST=smtp.transactional-provider.example
SMTP_PORT=587
SMTP_USERNAME=<provider-username>
SMTP_PASSWORD=<provider-password>
CORS_ALLOWED_ORIGINS=https://your-domain.example
MANAGEMENT_ENDPOINT_HEALTH_SHOW_DETAILS=never
MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE=health
SERVER_SHUTDOWN=graceful
SPRING_LIFECYCLE_TIMEOUT_PER_SHUTDOWN_PHASE=30s
```

Khi dùng Docker Compose, đặt `BACKEND_PROFILES=docker,production` và dùng các biến `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` trong `.env`. Profile production bắt buộc SMTP giao dịch có STARTTLS. Đặt `ADMIN_EMAIL` và `ADMIN_PASSWORD` để khởi tạo tài khoản quản trị lần đầu.

Không commit file secret; hạn chế quyền filesystem; luân chuyển bí mật từng môi trường. Redis production cần ACL/password phù hợp và network riêng; chỉ đặt REDIS_PASSWORD phía app mà không cấu hình server Redis thì kết nối sẽ lỗi.

Không tăng Hikari pool hay thread count tùy tiện: tổng connection của mọi replica phải nằm trong ngân sách DB. Chọn Xmx, container memory limit và CPU theo đo đạc, chừa RAM cho native memory, OS và DB.

## 5. PostgreSQL: migration tách khỏi runtime

Tạo role migration sở hữu object cần thay đổi; role hotel_app chỉ có quyền dữ liệu thực sự cần. Thực hiện bằng DBA với tên role/schema được kiểm tra.

Trong lượt benchmark ngày 31/10/2026, backend kết nối PostgreSQL chạy trên Windows tại localhost:5432, không phải container hotel-postgres. Xác minh host/database/schema và dữ liệu trước khi dump. Backup nhầm container có thể tạo file dump hợp lệ nhưng thiếu dữ liệu đang dùng.

Trình tự: backup -> chạy migration bằng role migration -> khởi động app với role runtime và Flyway đã tắt ở runtime (SPRING_FLYWAY_ENABLED=false) -> JPA validate -> smoke test.

Không tắt Flyway trước khi đã có migration job thay thế. Vấn đề quyền V9 từng xảy ra tại local cho thấy cần kiểm tra quyền trên staging trước release. Không dùng REASSIGN OWNED BY postgres hàng loạt để khắc phục production.

Migration đã áp dụng phải bất biến. Muốn thay đổi hãy thêm version mới. Dùng expand/contract cho thay đổi lớn để app cũ/mới cùng hoạt động trong giai đoạn chuyển tiếp.

## 6. Reverse proxy và ứng dụng desktop

- Dùng TLS cho origin backend mà Electron truy cập. Trong LuxStay Desktop, mở **Cài đặt kết nối** và nhập đúng origin HTTPS.
- Proxy chuyển các API nghiệp vụ tới Spring Boot. Đặt Return URL và đăng ký IPN riêng theo [hướng dẫn VNPay](../../docs/PAYMENT_NOTIFICATION_SETUP.md).
- Tiến trình Next.js của Electron chạy loopback trên máy khách. `HOTEL_API_URL` là biến runtime phía server Next.js để chọn backend.
- Giới hạn kích thước request theo nghiệp vụ. Điểm tải ảnh cần chấp nhận multipart đến 3 MB.

## 7. Smoke test staging và production

Sau khi deploy staging, kiểm tra:

- Health chỉ trả thông tin tối thiểu; PostgreSQL và Redis thực sự kết nối được.
- Login/OTP bằng tài khoản thử, sai token/khóa user bị từ chối.
- Guest không đọc booking khác; staff không sửa hotel khác; admin có quyền đúng.
- Search -> hold -> thanh toán Sandbox -> IPN -> confirmed; không xác nhận chỉ qua return query.
- IPN lặp/sai chữ ký/sai tiền; hủy và expiration không hoàn kho hai lần.
- Refresh trang, reload session, cookie HTTPS, Origin và proxy đều hoạt động.
- Build mới trả version đúng; không còn port DB/Redis public.

Chạy performance test từ máy phát tải riêng vào staging với DB kích thước gần production. Số đo localhost hiện tại không quy đổi thẳng thành số người online hay cấu hình VPS.

## 8. Backup, rollback, quan sát

Đặt lịch backup PostgreSQL mã hóa ra nơi khác host, retention theo nhu cầu; thử restore vào database riêng và đo thời gian phục hồi. Snapshot volume không tự thay quy trình backup nhất quán.

Ghi rõ RPO (chấp nhận mất bao nhiêu dữ liệu) và RTO (thời gian khôi phục). Kiểm tra archive/PITR nếu cần mức phục hồi chặt hơn.

Rollback app bằng image/tag cũ chỉ an toàn nếu schema tương thích. Migration phá hủy dữ liệu không có nút undo tự động; cần kế hoạch roll-forward hoặc restore đã thử. Không docker compose down -v trên production.

Theo dõi p95/p99, 5xx, DB pool pending, lock wait/deadlock, Redis lỗi, executor queue/rejected, booking pending quá hạn và thanh toán không đối soát. Alert có người chịu trách nhiệm và hướng xử lý.

Không log OTP, JWT, secret, password, chữ ký VNPay hoặc PII thừa. Giới hạn kích thước/retention log và quyền đọc.

## 9. Trình tự go-live

1. Hoàn thành checklist và staging tests; chọn release image cụ thể.
2. Backup và xác nhận restore gần nhất thành công.
3. Migration một lần với role migration, xác minh schema.
4. Start app mới, health/readiness và smoke test qua HTTPS.
5. Cho traffic tăng dần, quan sát lỗi/latency và nghiệp vụ.
6. Nếu ngưỡng thất bại: ngừng tăng traffic, rollback app tương thích hoặc thực hiện kế hoạch phục hồi.

Tài liệu triển khai Compose chính thức: [Use Compose in production](https://docs.docker.com/compose/how-tos/production/). Các ví dụ ở đây cần điều chỉnh theo host/domain thực tế; chưa có production deployment nào được thực hiện trong phiên này.
