# LuxStay AI Service 0.2

Trang **Trợ lý LuxStay** tại `/desktop/assistant` đã tích hợp dịch vụ qua proxy Next.js. Mô hình chỉ trích xuất yêu cầu JSON; giá, phòng trống, dữ liệu lễ tân và báo cáo lấy từ Spring Boot.

| Tính năng | Phạm vi bản này |
| --- | --- |
| Tìm phòng qua hội thoại | Tiếng Việt, bộ lọc ngày/khách/ngân sách, hỏi thiếu dữ liệu, nhiều lượt |
| So sánh và tư vấn | Chọn 2–3 loại phòng; giá, tổng tiền, sức chứa, tồn phòng, mô tả; ưu tiên giá hoặc sức chứa |
| Hướng dẫn/chính sách | FAQ có nguồn; không suy đoán các chính sách riêng chưa có dữ liệu |
| Trợ lý nhân viên | Tổng hợp, chờ nhận, cần trả, đang ở, chờ thanh toán; giới hạn khách sạn được phân công |
| Báo cáo quản trị | Công suất tháng/quý/năm, so sánh hai khoảng; doanh thu/tổng quan toàn hệ thống |

Biểu mẫu cho cả năm nhóm dùng được **không cần LLM**. Hội thoại tự nhiên cần key/model phù hợp; phải kiểm thử thêm với provider được chọn.

## Chạy

Python >=3.10. Service dùng thư viện chuẩn, không cần cài package.

```powershell
cd D:\hotel-booking-desktop\ai-service
Copy-Item .env.example .env
# Điền đồng thời LLM_API_KEY và LLM_MODEL để bật hội thoại.
python -m ai_service
```

Service mặc định `http://127.0.0.1:8091`, backend `http://localhost:8080`. Backend và desktop cần chạy riêng. Tại thư mục gốc dùng `npm run build`, sau đó `npm start` để chạy giao diện mới; bộ cài .exe cũ chưa tự cập nhật.

Adapter dùng `POST <LLM_BASE_URL>/chat/completions`, bearer key, JSON mode và `max_completion_tokens:1500`. Model/provider phải hỗ trợ các tham số này. Không cố định model hay mức giá. [Giao thức Chat Completions](https://developers.openai.com/api/reference/resources/chat).

Bỏ trống CẢ key/model nếu chưa dùng LLM. Chat trả 503 `AI_NOT_CONFIGURED`; các endpoint cấu trúc vẫn hoạt động, không giả dữ liệu.

Frontend proxy `/api/ai/[action]` đọc `AI_SERVICE_URL` (mặc định loopback 8091) và `AI_SERVICE_TOKEN` từ môi trường server. Xem `frontend/.env.example`. Với Electron đóng gói, đặt các biến này trong môi trường khởi chạy ứng dụng nếu cần. Khóa LLM chỉ nằm trong môi trường AI service, không xuống renderer.

`HOTEL_API_URL` của service phải trùng backend desktop. Proxy gửi định danh backend; service từ chối 409 khi lệch để tránh chọn phòng từ hệ thống khác.

## API

[openapi.json](openapi.json) mô tả hợp đồng đầy đủ. POST cần JSON, body tối đa 16 KiB, message tối đa 2.000 ký tự.

| Endpoint | Body | Quyền |
| --- | --- | --- |
| GET /health | — | Liveness/cờ cấu hình, không kiểm tra upstream sẵn sàng |
| POST /v1/chat | {message,context?} | Công cụ riêng xác minh phiên khi cần |
| POST /v1/search | {filters} | Public |
| POST /v1/compare | {filters,roomTypeIds,preference?} | Public |
| POST /v1/faq | {topic} | Public |
| POST /v1/staff | {task?,hotelId?,date?} | STAFF/ADMIN |
| POST /v1/reports | {metric?,hotelId?,from?,to?,compareFrom?,compareTo?,groupBy?,period?} | ADMIN |

Với tính năng riêng, server gửi JWT gốc bằng `x-hotel-access-token`. Service luôn gọi `GET /api/auth/me` để backend xác minh phiên/chữ ký/quyền, rồi gửi chính JWT đó đến API được bảo vệ. Không nhận role/assignedHotelId/accessToken trong body và không cấp quyền từ JWT chỉ decode.

`Authorization: Bearer <AI_SERVICE_TOKEN>` là credential nội bộ riêng, không thay JWT người dùng. JWT không vào prompt, log hoặc phản hồi. Dữ liệu booking/report được xử lý bằng mã và không gửi tới mô hình.

### Tìm và so sánh

Filters: location/hotelId, checkIn/checkOut (YYYY-MM-DD), guests, rooms, maxPricePerNight, maxTotalPrice. Cần ngày, số khách và địa điểm/hotelId; thiếu trả clarification. Ngày tìm phòng không ở quá khứ và tối đa 365 đêm.

- guests là số khách **mỗi phòng**, đúng backend hiện tại; chưa phân bổ tổng khách giữa nhiều phòng.
- rooms mặc định 1; chỉ gợi ý khách sạn active.
- location khớp từ trong tên/địa chỉ, bỏ dấu; chưa có bản đồ/fuzzy search/khoảng cách.
- maxPricePerNight là VND/phòng/đêm; maxTotalPrice là tất cả phòng và số đêm, số nguyên không âm.
- Backend totalPrice là một phòng. Service thêm totalPricePerRoom và totalForRequestedRooms. Không cộng phí/thuế ngoài dữ liệu backend.
- bookingPath dẫn tới luồng đặt hiện có, null khi rooms>1 vì màn hình hiện chỉ đặt từng phòng.

Ví dụ gọi /v1/search:

```json
{"filters":{"location":"Đà Nẵng","checkIn":"2026-12-20","checkOut":"2026-12-22","guests":2,"rooms":1,"maxPricePerNight":1000000}}
```

Thay ngày bằng ngày tương lai có tồn phòng. Với /v1/compare, thêm roomTypeIds chứa 2–3 ID từ kết quả thật và preference=price|capacity. So sánh cùng kỳ, chỉ rõ lựa chọn vượt ngân sách; không thay phòng hết chỗ hoặc gán giá giả.

Chat gửi lại reply.state vào context. Context chỉ có bộ lọc/lựa chọn/tham số tác vụ, không có bảng nội bộ. Server không lưu hội thoại; frontend không lưu localStorage và xóa trạng thái khi đổi tài khoản/vai trò/phân công.

### Lễ tân

task=summary|arrivals|departures|inhouse|pending. STAFF chỉ xem khách sạn được phân công từ phiên đã xác minh; yêu cầu khác scope bị 403, chưa phân công bị từ chối. ADMIN cần chọn khách sạn.

Arrivals: CONFIRMED có checkIn bằng ngày chọn. Departures: CHECKED_IN có checkOut bằng ngày chọn. Pending: PENDING_PAYMENT có checkIn bằng ngày chọn. Inhouse: CHECKED_IN hiện tại, không tái dựng lịch sử ngày khác. Summary đếm **đơn**, không đếm khách. Trạng thái luôn là trạng thái hiện tại.

Danh sách hiển thị tối đa 50 dòng, có tổng số; không trả email/số điện thoại. Chưa có phân công dọn phòng hay tự check-in/out.

### Báo cáo

metric=occupancy cần hotelId/from/to, cho phép ngày quá khứ. Có thể thêm compareFrom/compareTo. groupBy=MONTH|QUARTER|YEAR. Backend báo cáo **bao gồm ngày cuối**, khác ngày trả phòng của tìm kiếm. Mỗi khoảng cần hai ngày khác nhau, tối đa 366 ngày kể hai đầu.

Công suất tính từ tổng đêm phòng đã đặt / tổng đêm phòng có dữ liệu, không trung bình phần trăm. Chênh lệch là **điểm phần trăm**. Thiếu mẫu số là chưa có dữ liệu, không phải 0%. Backend chưa cung cấp độ phủ nên service không khẳng định đã có đủ mọi ngày; không suy đoán nguyên nhân và không dự báo.

metric=revenue|overview chỉ hỗ trợ toàn hệ thống hôm nay/tháng hiện tại (period=today|this_month). Chưa có doanh thu tùy chọn theo khách sạn hoặc so sánh lịch sử. Doanh thu backend là tổng giá trị đơn CONFIRMED/CHECKED_IN/CHECKED_OUT theo ngày tạo, múi giờ Asia/Ho_Chi_Minh; **không phải số đối soát tiền đã thanh toán**.

FAQ topic=booking|payment|cancellation|offline|policies. Đây là nội dung có nguồn trong repository, chưa phải RAG vector. Chưa có chính sách được duyệt cho giờ check-in/out, phụ thu, hoàn tiền, ăn sáng hoặc thêm giường của từng khách sạn; trợ lý yêu cầu xác nhận với khách sạn.

## Kiểm tra và triển khai

```powershell
python scripts\check.py
python -m unittest discover -s test -p "test_*.py" -v
# tại gốc:
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm run build
```

Test Python dùng HTTP giả lập cho API service, backend, quyền staff/admin, tìm/so sánh phòng, báo cáo, xác thực dữ liệu và cấu hình. Không gọi AI trả phí hay ghi backend thật.

Cần kiểm thử tiếp với tài khoản/backend thật và provider đã chọn; mock không thay nghiệm thu production.

Mặc định bind loopback; ngoài loopback bắt buộc AI_SERVICE_TOKEN >=32 ký tự. Không mở CORS, từ chối browser Origin, URL upstream HTTPS trừ HTTP loopback, không theo redirect. Không log prompt/credential/private payload.

Giới hạn 30 request/phút/IP, 8 đồng thời/process. Qua proxy nhiều người dùng chung IP, cần quota theo tài khoản khi triển khai công khai. Timeout LLM 20s, backend 10s/lần; proxy chờ tối đa 60s.

Docker: dùng `Dockerfile` (target `ai-service`) và `docker-compose.yml` ở thư mục gốc. Image chạy user không đặc quyền và không copy .env. Compose cho container dùng chung network namespace với backend nên `HOTEL_API_URL=http://localhost:8080` vẫn hợp lệ; bắt buộc `AI_SERVICE_TOKEN` >= 32 ký tự. Dịch vụ AI triển khai riêng như backend, không đóng gói vào Electron.

### Kiểm tra runtime desktop với dữ liệu giả lập

Sau khi build, chạy từ gốc: `python ai-service\scripts\desktop-smoke.py`. Thêm `--preview` để mở máy chủ xem giao diện trong 10 phút. Kịch bản kiểm tra route Next.js thực cho tìm/so sánh/FAQ, staff/admin, sai quyền, thiếu phiên và chat chưa cấu hình. Backend, tài khoản và báo cáo đều là dữ liệu kiểm thử cục bộ; không gọi AI trả phí. Node.js vẫn cần thiết cho frontend Next.js; AI service chạy độc lập bằng Python.
