import { AppError } from "./errors.js";

function integer(value, fallback, min, max, name) {
  const n = value === undefined || value === "" ? fallback : Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(name + " không hợp lệ.");
  return n;
}
function baseUrl(value, name) {
  let url;
  try { url = new URL(value); } catch { throw new Error(name + " không hợp lệ."); }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash || (url.protocol === "http:" && !loopback)) {
    throw new Error(name + " phải dùng HTTPS (HTTP chỉ cho loopback), không chứa thông tin đăng nhập/query/hash.");
  }
  return url.toString().replace(/\/$/, "");
}
export function loadConfig(env = process.env) {
  const host = env.AI_HOST || "127.0.0.1";
  const token = env.AI_SERVICE_TOKEN || "";
  if (token && token.length < 32) throw new Error("AI_SERVICE_TOKEN cần ít nhất 32 ký tự.");
  if (!["127.0.0.1", "::1", "localhost"].includes(host) && !token) {
    throw new Error("Cần AI_SERVICE_TOKEN khi mở dịch vụ ra ngoài loopback.");
  }
  const timezone = env.AI_TIMEZONE || "Asia/Bangkok";
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }); }
  catch { throw new Error("AI_TIMEZONE không hợp lệ."); }
  const llmApiKey = env.LLM_API_KEY || "";
  const llmModel = env.LLM_MODEL || "";
  if (Boolean(llmApiKey) !== Boolean(llmModel)) {
    throw new Error("Cần cấu hình đồng thời LLM_API_KEY và LLM_MODEL.");
  }
  return Object.freeze({
    host, token, timezone,
    port: integer(env.AI_PORT, 8091, 1, 65535, "AI_PORT"),
    hotelBaseUrl: baseUrl(env.HOTEL_API_URL || "http://localhost:8080", "HOTEL_API_URL"),
    llmBaseUrl: baseUrl(env.LLM_BASE_URL || "https://api.openai.com/v1", "LLM_BASE_URL"),
    llmApiKey, llmModel,
    llmTimeoutMs: integer(env.LLM_TIMEOUT_MS, 20000, 100, 60000, "LLM_TIMEOUT_MS"),
    hotelTimeoutMs: integer(env.HOTEL_TIMEOUT_MS, 10000, 100, 30000, "HOTEL_TIMEOUT_MS"),
    bodyLimit: 16384,
  });
}
export function assertModelConfigured(config) {
  if (!config.llmApiKey || !config.llmModel) {
    throw new AppError(503, "AI_NOT_CONFIGURED",
      "Chưa cấu hình LLM_API_KEY và LLM_MODEL. Có thể dùng /v1/search với bộ lọc hoặc /v1/faq.");
  }
}
