# Kiểm thử VNPay và thông báo LuxStay

## VNPay sandbox

Điền `VNPAY_TMN_CODE` và `VNPAY_HASH_SECRET` của merchant sandbox vào `.env` chạy Docker hoặc `backend/.env` chạy Maven. `VNPAY_PAY_URL` và `VNPAY_REFUND_URL` mặc định trỏ tới sandbox. Đặt `VNPAY_REFUND_IP_ADDRESS` theo địa chỉ máy gọi API đã đăng ký nếu merchant yêu cầu. [Tài liệu thanh toán VNPay](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html)

- **Return URL** đặt `VNPAY_RETURN_URL=http://localhost:8080/api/payments/vnpay/return` nếu trình duyệt và backend cùng máy. Trang này kiểm tra chữ ký và đọc kết quả đã lưu. Có thể đặt thêm `VNPAY_APP_URL` là origin HTTPS của frontend web hoặc địa chỉ loopback của frontend chạy cố định để đưa trình duyệt về trang chi tiết đơn. Với Electron, có thể để trống và quay lại cửa sổ ứng dụng.
- **IPN URL** đăng ký địa chỉ HTTPS công khai kết thúc bằng `/api/payments/vnpay/ipn` với merchant sandbox. Khi dùng tunnel cho máy phát triển, cấu hình ingress chỉ công khai đường dẫn IPN tới backend. VNPay gọi IPN từ máy chủ của họ, nên URL loopback của người dùng chỉ phù hợp với Return URL. [Mô hình kết nối VNPay](https://sandbox.vnpayment.vn/apis/docs/mo-hinh-ket-noi/)
- **Giao dịch thử** dùng một tài khoản LuxStay thử nghiệm có email nhận được và chức năng thanh toán sandbox của merchant. Sau khi ứng dụng về trang chi tiết, kiểm tra đơn đã chuyển sang `CONFIRMED`, thanh toán là `SUCCESS` và hộp thư nhận thông báo đặt phòng và thanh toán.
- **Hoàn tiền** hủy đơn đã thanh toán còn trong hạn. Kiểm tra số tiền hoàn bằng tiền đã thanh toán trừ phí hủy, hoặc hoàn toàn phần nếu VNPay báo giao dịch thành công sau khi đơn đã hủy hoặc hết hạn. Xem trạng thái và mã hoàn ở **Quản lý Thanh toán**. [Đặc tả hoàn tiền VNPay](https://sandbox.vnpayment.vn/apis/docs/truy-van-hoan-tien/querydr%26refund.html)
- **Đối soát** khi trạng thái là **Chờ đối soát**, kiểm tra giao dịch gốc và tình trạng hoàn trên Merchant Portal. Chỉ xác nhận trong LuxStay khi VNPay đã hoàn đúng số tiền và có mã giao dịch hoàn. Áp dụng cả với giao dịch cũ thiếu ngày tạo đã ký, tình huống timeout và phản hồi VNPay chưa xác nhận đã hoàn. Nút xác nhận chỉ cập nhật kết quả đối soát nội bộ.

## Email và Zalo

Điền biến SMTP theo [hướng dẫn email](OTP_EMAIL_SETUP.md). Email xác nhận đặt phòng và thanh toán được xếp hàng trong cùng giao dịch ghi nhận đơn hoặc thanh toán. Khi SMTP báo lỗi, ứng dụng thử lại sau khoảng 1 phút rồi 5 phút. Sau ba lần thất bại, ứng dụng chuyển sang Zalo nếu đã cấu hình. OTP vẫn gửi đồng bộ.

Bật `ZALO_ENABLED=true` và đặt `ZALO_OA_ACCESS_TOKEN` cùng ID của các template đã duyệt. Mẫu xác nhận đặt phòng dùng `booking_code`, `hotel_name`, `check_in`, `check_out`. Mẫu thanh toán dùng `booking_code` và `amount`. Số điện thoại Việt Nam được chuẩn hóa sang đầu `84`. Trạng thái `ACCEPTED` cho biết Zalo đã nhận yêu cầu gửi. `SKIPPED` dùng khi chưa bật Zalo, thiếu cấu hình hoặc thiếu số điện thoại hợp lệ. [API ZBS gửi tin theo số điện thoại](https://stc-developers.zdn.vn/docs/v2/zbs-template-message/gui-tin-template-qua-sdt/api-gui-tin-qua-sdt/api-gui-tin)

Docker dùng `/actuator/health/readiness`. Readiness phụ thuộc vào ứng dụng, PostgreSQL và Redis. Lỗi SMTP được theo dõi qua kết quả gửi thông báo.

`mvn verify` kiểm thử callback có chữ ký, đặt phòng, hoàn tiền, hàng đợi thông báo và readiness với PostgreSQL và Redis trong Testcontainers. Kiểm thử dùng phản hồi VNPay và SMTP được kiểm soát để chạy lặp lại.
