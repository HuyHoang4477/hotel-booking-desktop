import { AppError } from "./errors.js";

// Deliberately bounded: do not buffer unbounded upstream responses or follow credential redirects.
export async function requestJson(url, options, { timeoutMs, label, fetchImpl = fetch, limit = 1048576, preserveAuth = false }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { ...options, redirect: "error", signal: controller.signal });
    if (!response.ok) {
      await response.body?.cancel();
      if (preserveAuth && [401, 403].includes(response.status)) {
        throw new AppError(response.status, response.status === 401 ? "SESSION_EXPIRED" : "FORBIDDEN",
          response.status === 401 ? "Phiên đăng nhập không hợp lệ hoặc đã hết hạn." : "Tài khoản không có quyền đọc dữ liệu này.");
      }
      throw new AppError(response.status === 429 ? 503 : 502, label + "_UNAVAILABLE", "Không thể lấy phản hồi từ " + label + ".");
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Missing response body");
    let size = 0;
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error("Response too large");
      }
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (controller.signal.aborted) throw new AppError(504, label + "_TIMEOUT", label + " phản hồi quá chậm.");
    throw new AppError(502, label + "_INVALID_RESPONSE", label + " không khả dụng hoặc phản hồi không hợp lệ.");
  } finally {
    clearTimeout(timer);
  }
}
