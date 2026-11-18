import { createServer as httpServer } from "node:http";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { AppError, badRequest } from "./errors.js";
import { onlyKeys } from "./validation.js";
import { faq } from "./knowledge.js";

function send(res, status, payload, requestId) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "X-Request-Id": requestId,
  });
  res.end(JSON.stringify(payload));
}
function authorized(header, token) {
  if (!token) return true;
  const expected = Buffer.from("Bearer " + token);
  const actual = Buffer.from(typeof header === "string" ? header : "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const timer = setTimeout(() => finish(badRequest("Thời gian gửi yêu cầu quá lâu.")), 10000);
    function finish(error, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) { req.resume(); reject(error); } else resolve(value);
    }
    req.on("error", () => finish(badRequest("Không thể đọc yêu cầu.")));
    req.on("aborted", () => finish(badRequest("Yêu cầu bị ngắt.")));
    req.on("data", chunk => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) return finish(new AppError(413, "BODY_TOO_LARGE", "Yêu cầu vượt quá 16 KiB."));
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      try { finish(null, JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { finish(badRequest("Nội dung cần là JSON hợp lệ.")); }
    });
  });
}
export function createServer({ config, assistant, logger = console }) {
  const clients = new Map();
  let inFlight = 0;
  const server = httpServer(async (req, res) => {
    const requestId = randomUUID();
    try {
      // Server-to-server API: no browser origins, no permissive CORS, no browser cookies; a dedicated header carries the backend access token.
      if (req.headers.origin !== undefined) throw new AppError(403, "ORIGIN_NOT_ALLOWED", "Gọi AI service qua server của ứng dụng.");
      if (req.method === "GET" && req.url === "/health") {
        if (req.headers["x-hotel-backend-url"] && req.headers["x-hotel-backend-url"].replace(/\/$/, "") !== config.hotelBaseUrl) {
          throw new AppError(409, "BACKEND_MISMATCH", "Trợ lý đang kết nối máy chủ khác. Hãy đồng bộ HOTEL_API_URL của AI service với ứng dụng.");
        }
        return send(res, 200, {
          status: "ok", service: "luxstay-ai-service",
          aiConfigured: Boolean(config.llmApiKey && config.llmModel),
          capabilities: { naturalLanguage: Boolean(config.llmApiKey && config.llmModel), structuredSearch: true, comparison: true, faq: true, staff: true, reports: true },
        }, requestId);
      }
      if (!authorized(req.headers.authorization, config.token)) throw new AppError(401, "UNAUTHORIZED", "Cần mã truy cập AI service hợp lệ.");
      if (req.headers["x-hotel-backend-url"] &&
          req.headers["x-hotel-backend-url"].replace(/\/$/, "") !== config.hotelBaseUrl) {
        throw new AppError(409, "BACKEND_MISMATCH", "Trợ lý đang kết nối máy chủ khác. Hãy đồng bộ HOTEL_API_URL của AI service với ứng dụng.");
      }
      if (req.method !== "POST" || !["/v1/chat", "/v1/search", "/v1/compare", "/v1/staff", "/v1/reports", "/v1/faq"].includes(req.url)) {
        throw new AppError(404, "NOT_FOUND", "Không tìm thấy API.");
      }
      const address = req.socket.remoteAddress || "unknown";
      const current = Date.now();
      // Bounded map and lazy expiry, no background timer holding the process open.
      for (const [key, value] of clients) if (value.until <= current) clients.delete(key);
      const bucket = clients.get(address) || { count: 0, until: current + 60000 };
      if (bucket.count >= 30 || (!clients.has(address) && clients.size >= 1000)) {
        res.setHeader("Retry-After", "60");
        throw new AppError(429, "RATE_LIMITED", "Quá nhiều yêu cầu. Vui lòng thử lại sau.");
      }
      bucket.count++;
      clients.set(address, bucket);
      if (inFlight >= 8) throw new AppError(503, "SERVICE_BUSY", "Dịch vụ đang bận. Vui lòng thử lại sau.");
      if ((req.headers["content-type"] || "").split(";")[0].trim().toLowerCase() !== "application/json") {
        throw new AppError(415, "UNSUPPORTED_MEDIA_TYPE", "Cần Content-Type: application/json.");
      }
      inFlight++;
      let result;
      try {
        const body = await readJson(req, config.bodyLimit);
        const accessToken = req.headers["x-hotel-access-token"];
        if (req.url === "/v1/chat") result = await assistant.chat(body, accessToken);
        else if (req.url === "/v1/search") {
          onlyKeys(body, ["filters"]);
          if (!body.filters) throw badRequest("Thiếu filters.");
          result = await assistant.search(body.filters);
        } else if (req.url === "/v1/compare") {
          onlyKeys(body, ["filters", "roomTypeIds", "preference"]);
          result = await assistant.compare(body);
        } else if (req.url === "/v1/staff") {
          onlyKeys(body, ["hotelId", "date", "task"]);
          result = await assistant.staff(body, accessToken);
        } else if (req.url === "/v1/reports") {
          onlyKeys(body, ["hotelId", "metric", "period", "from", "to", "compareFrom", "compareTo", "groupBy"]);
          result = await assistant.report(body, accessToken);
        } else {
          onlyKeys(body, ["topic"]);
          const entry = faq(body.topic);
          if (!entry) throw badRequest("topic phải là booking, payment, cancellation, offline hoặc policies.");
          result = { kind: "faq", answer: entry.answer, sources: entry.sources };
        }
      } finally { inFlight--; }
      send(res, 200, { ...result, requestId }, requestId);
    } catch (error) {
      const known = error instanceof AppError;
      if (!known) logger.error(JSON.stringify({ requestId, code: "INTERNAL_ERROR" }));
      // Never log prompts, model responses, tokens, backend payloads or raw exception messages.
      if (!res.headersSent && !res.destroyed) send(res, known ? error.status : 500, {
        error: { code: known ? error.code : "INTERNAL_ERROR", message: known ? error.message : "Dịch vụ gặp lỗi nội bộ." },
        requestId,
      }, requestId);
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  server.maxRequestsPerSocket = 100;
  return server;
}
