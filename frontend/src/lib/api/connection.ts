export type BackendConnection = "checking" | "online" | "offline" | "unavailable";

export const OFFLINE_MESSAGE = "Không kết nối được máy chủ. Kiểm tra mạng hoặc địa chỉ trong Cài đặt kết nối.";
export const UNAVAILABLE_MESSAGE = "Máy chủ đang bận hoặc chưa sẵn sàng. Vui lòng thử lại sau.";
export const TIMEOUT_MESSAGE = "Máy chủ phản hồi quá chậm. Hãy tải lại dữ liệu trước khi gửi lại thao tác vừa rồi.";

export function apiErrorMessage(status: number, message: unknown) {
    if (status === 504) return TIMEOUT_MESSAGE;
    if (status === 502) return OFFLINE_MESSAGE;
    if (status === 500) return "Máy chủ gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại sau.";
    if (typeof message === "string" && message.trim()) return message;
    if (status === 503) return UNAVAILABLE_MESSAGE;
    if (status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
    if (status === 403) return "Bạn chưa có quyền thực hiện thao tác này.";
    if (status === 404) return "Không tìm thấy dữ liệu yêu cầu.";
    return "Yêu cầu chưa hoàn tất. Vui lòng kiểm tra dữ liệu và thử lại.";
}
