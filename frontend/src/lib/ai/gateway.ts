// Standard Web API implementation, shared by Next.js and HTTP contract tests.
import { isSameOrigin } from "@/lib/http/origin";

export interface AiGatewayOptions {
    accessToken: string | null;
    backendUrl: string;
    serviceUrl: string;
    serviceToken?: string;
    fetchImpl?: typeof fetch;
}

const ACTIONS = ["chat", "search", "compare", "staff", "reports", "faq", "status"];

class BodyLimitError extends RangeError {
    readonly source: "client" | "upstream";

    constructor(source: "client" | "upstream") {
        super("Body limit");
        this.name = "BodyLimitError";
        this.source = source;
    }
}

function json(value: unknown, status = 200, headers: Record<string, string> = {}) {
    return Response.json(value, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function serviceBase(value: string) {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
        (url.protocol !== "https:" && !(url.protocol === "http:" && local)) ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        url.pathname !== "/"
    ) {
        throw new Error("Invalid service URL");
    }
    return url.origin;
}

async function limitedText(
    stream: ReadableStream<Uint8Array> | null,
    limit: number,
    source: "client" | "upstream"
) {
    if (!stream) return "";
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let length = 0;
    let result = "";
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) return result + decoder.decode();
            length += value.byteLength;
            if (length > limit) {
                await reader.cancel();
                throw new BodyLimitError(source);
            }
            result += decoder.decode(value, { stream: true });
        }
    } finally {
        reader.releaseLock();
    }
}

export async function proxyAiRequest(
    request: Request,
    action: string,
    options: AiGatewayOptions
): Promise<Response> {
    if (!ACTIONS.includes(action)) {
        return json({ message: "Không tìm thấy chức năng trợ lý." }, 404);
    }
    if ((action === "status" && request.method !== "GET") || (action !== "status" && request.method !== "POST")) {
        return json({ message: "Phương thức không hợp lệ." }, 405);
    }
    if (request.method === "POST" && !isSameOrigin(request)) {
        return json({ message: "Origin không hợp lệ." }, 403);
    }
    const mediaType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (request.method === "POST" && mediaType !== "application/json") {
        return json({ message: "Yêu cầu phải là JSON." }, 415);
    }

    try {
        const headers = new Headers({
            Accept: "application/json",
            "x-hotel-backend-url": options.backendUrl.replace(/\/$/, ""),
        });
        if (options.serviceToken) headers.set("Authorization", "Bearer " + options.serviceToken);
        if (options.accessToken && action !== "status") {
            headers.set("x-hotel-access-token", options.accessToken);
        }

        let body: string | undefined;
        if (request.method === "POST") {
            body = await limitedText(request.body, 16384, "client");
            try {
                JSON.parse(body);
            } catch {
                return json({ message: "JSON không hợp lệ." }, 400);
            }
            headers.set("Content-Type", "application/json");
        }

        const upstream = await (options.fetchImpl ?? fetch)(
            serviceBase(options.serviceUrl) + (action === "status" ? "/health" : "/v1/" + action),
            {
                method: request.method,
                headers,
                body,
                cache: "no-store",
                redirect: "error",
                signal: AbortSignal.any([request.signal, AbortSignal.timeout(60000)]),
            }
        );

        const raw = await limitedText(upstream.body, 262144, "upstream");
        let payload: Record<string, unknown> | null = null;
        try {
            payload = JSON.parse(raw);
        } catch {
            return json({ message: "Phản hồi từ trợ lý không hợp lệ." }, 502);
        }

        if (!upstream.ok) {
            const errObj = payload && typeof payload === "object" && payload.error && typeof payload.error === "object"
                ? (payload.error as Record<string, unknown>)
                : null;
            const code = typeof errObj?.code === "string" ? errObj.code : "AI_UNAVAILABLE";
            const status =
                upstream.status === 401 && !["SESSION_EXPIRED", "AUTH_REQUIRED"].includes(code)
                    ? 502
                    : upstream.status;
            const safeMessage =
                code === "AI_NOT_CONFIGURED"
                    ? "Hội thoại AI chưa được bật. Bạn có thể dùng biểu mẫu tìm, so sánh phòng hoặc đọc hướng dẫn."
                    : code === "BACKEND_MISMATCH"
                        ? "Trợ lý và ứng dụng đang kết nối hai máy chủ khác nhau. Vui lòng nhờ quản trị viên kiểm tra cấu hình kết nối."
                        : code === "UNAUTHORIZED"
                            ? "Kết nối nội bộ tới trợ lý chưa được cấu hình đúng."
                            : typeof errObj?.message === "string"
                                ? errObj.message
                                : "Trợ lý chưa sẵn sàng. Vui lòng thử lại.";
            const retryAfter = upstream.headers.get("retry-after");
            return json(
                { message: safeMessage, code, requestId: payload?.requestId },
                status,
                retryAfter && /^\d{1,5}$/.test(retryAfter) ? { "Retry-After": retryAfter } : {}
            );
        }

        return json(payload);
    } catch (error) {
        if (error instanceof BodyLimitError) {
            if (error.source === "client") {
                return json({ message: "Nội dung vượt giới hạn xử lý." }, 413);
            }
            return json({ message: "Phản hồi từ trợ lý vượt quá giới hạn cho phép." }, 502);
        }
        if (error instanceof Error && error.name === "TimeoutError") {
            return json({ message: "Trợ lý phản hồi quá chậm. Vui lòng thử lại sau." }, 504);
        }
        return json({ message: "Chưa kết nối được dịch vụ trợ lý. Vui lòng kiểm tra dịch vụ và thử lại." }, 502);
    }
}
