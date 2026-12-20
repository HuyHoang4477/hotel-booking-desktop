knowledge = [
    {
        "id": "policies", "title": "Chính sách riêng của khách sạn",
        "answer": "Hệ thống chưa có chính sách được duyệt về giờ nhận/trả phòng, nhận sớm/trả muộn, phụ thu, ăn sáng, thêm giường hoặc điều kiện hoàn tiền của từng khách sạn. Vui lòng liên hệ khách sạn để xác nhận các điều kiện này trước khi đặt. Tôi không thể xác nhận dịch vụ miễn phí hay cam kết hoàn tiền khi chưa có dữ liệu.",
        "sources": [{"title": "Phạm vi dữ liệu chính sách hiện có", "path": "backend/src/main/java/com/hotel/booking/inventory/dto/HotelResponse.java"}],
    },
    {
        "id": "booking", "title": "Tìm và đặt phòng",
        "answer": "Bạn chọn ngày ở, số khách rồi tìm phòng trống. Khi chọn phòng, ứng dụng yêu cầu đăng nhập và chuyển sang bước giữ phòng/thanh toán. Kết quả tìm kiếm chưa phải xác nhận giữ phòng; giá và tồn phòng được kiểm tra lại khi đặt.",
        "sources": [
            {"title": "Luồng đặt phòng", "path": "frontend/src/app/book/page.tsx"},
            {"title": "Kiểm tra phòng trống", "path": "backend/src/main/java/com/hotel/booking/availability/service/AvailabilityService.java"},
        ],
    },
    {
        "id": "payment", "title": "Thanh toán VNPay",
        "answer": "Trên desktop, VNPay mở trong trình duyệt mặc định. Trạng thái thanh toán chính thức được ứng dụng lấy từ backend sau thông báo IPN. Nếu trạng thái chưa cập nhật, hãy kiểm tra lại đơn trong ứng dụng.",
        "sources": [{"title": "Hướng dẫn LuxHotel Desktop", "path": "README.md"}],
    },
    {
        "id": "cancellation", "title": "Hủy đặt phòng",
        "answer": "Backend hiện cho phép hủy đơn ở trạng thái PENDING_PAYMENT hoặc CONFIRMED sau khi kiểm tra quyền truy cập. Hãy mở đơn trong ứng dụng để kiểm tra và xác nhận hủy. Thông tin này không xác nhận quyền hoàn tiền; cần liên hệ khách sạn về điều kiện hoàn tiền.",
        "sources": [{"title": "Quy tắc hủy đơn", "path": "backend/src/main/java/com/hotel/booking/booking/service/BookingService.java"}],
    },
    {
        "id": "offline", "title": "Sử dụng khi mất mạng",
        "answer": "Giao diện desktop được đóng gói cục bộ, nhưng nghiệp vụ đặt phòng vẫn cần kết nối backend. Ứng dụng hiện chưa hỗ trợ đặt phòng ngoại tuyến. Có thể kiểm tra địa chỉ backend trong Cài đặt kết nối.",
        "sources": [{"title": "Hướng dẫn LuxHotel Desktop", "path": "README.md"}],
    },
]


def faq(topic):
    return next((entry for entry in knowledge if entry["id"] == topic), None)
