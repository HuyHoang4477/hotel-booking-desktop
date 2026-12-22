import { NextRequest, NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/api/client";
import { getAccessToken } from "@/lib/auth/session";
import { OFFLINE_MESSAGE, TIMEOUT_MESSAGE } from "@/lib/api/connection";
import { isSameOrigin } from "@/lib/http/origin";

const ALLOWED_PREFIXES = new Set([
    "hotels",
    "room-types",
    "rooms",
    "availability",
    "bookings",
    "payments",
    "reviews",
    "admin",
    "reports",
]);

const MAX_BODY_BYTES = 1_048_576;
const MAX_MULTIPART_BYTES = 3 * 1024 * 1024;
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

class PayloadTooLargeError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "PayloadTooLargeError";
    }
}

function sanitizeSegments(segments: string[]): string[] | null {
    if (!segments || segments.length === 0) return null;
    const prefix = segments[0];
    const allowedSmokePrefix = Boolean(process.env.DESKTOP_SMOKE_REPORT) && prefix === "desktop-test";
    if (!ALLOWED_PREFIXES.has(prefix) && !allowedSmokePrefix) return null;
    for (const seg of segments) {
        if (!seg || seg === "." || seg === ".." || seg.includes("/") || seg.includes("\\") || seg.includes("\0")) {
            return null;
        }
    }
    return segments;
}

async function readLimitedBytes(
    stream: ReadableStream<Uint8Array> | null,
    limit: number,
    message: string
): Promise<Uint8Array> {
    if (!stream) return new Uint8Array(0);
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > limit) {
                await reader.cancel();
                throw new PayloadTooLargeError(message);
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return merged;
}

async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    const isBodyless = request.method === "GET" || request.method === "HEAD";
    if (!isBodyless && !isSameOrigin(request)) {
        return NextResponse.json({ message: "Origin không hợp lệ" }, { status: 403 });
    }
    const safePath = sanitizeSegments((await params).path);
    if (!safePath) {
        return NextResponse.json({ message: "Đường dẫn API không hợp lệ" }, { status: 400 });
    }

    const token = await getAccessToken();
    const rawContentType = request.headers.get("content-type") || "";
    const multipart = rawContentType.toLowerCase().startsWith("multipart/form-data;");
    const headers = new Headers();
    if (!isBodyless) {
        headers.set("Content-Type", rawContentType || "application/json");
    }
    if (token) {
        headers.set("Authorization", `Bearer ${token}`);
    }

    let body: BodyInit | undefined;
    if (!isBodyless) {
        const limit = multipart ? MAX_MULTIPART_BYTES : MAX_BODY_BYTES;
        const limitMessage = multipart
            ? "Ảnh tải lên vượt quá dung lượng cho phép (tối đa 2 MB)."
            : "Dữ liệu yêu cầu quá lớn";
        const declaredLength = Number(request.headers.get("content-length"));
        if (Number.isFinite(declaredLength) && declaredLength > limit) {
            return NextResponse.json({ message: limitMessage }, { status: 413 });
        }
        try {
            const bytes = await readLimitedBytes(request.body, limit, limitMessage);
            body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        } catch (err) {
            if (err instanceof PayloadTooLargeError) {
                return NextResponse.json({ message: err.message }, { status: 413 });
            }
            return NextResponse.json({ message: "Không thể đọc dữ liệu yêu cầu" }, { status: 400 });
        }
    }

    try {
        const upstream = await fetch(
            `${API_BASE_URL}/api/${safePath.map(encodeURIComponent).join("/")}${request.nextUrl.search}`,
            {
                method: request.method,
                headers,
                cache: "no-store",
                redirect: "error",
                signal: AbortSignal.timeout(12000),
                body,
            }
        );
        const noBody = request.method === "HEAD" || NULL_BODY_STATUSES.has(upstream.status);
        return new NextResponse(noBody ? null : upstream.body, {
            status: upstream.status,
            headers: {
                "Content-Type": upstream.headers.get("content-type") || "application/json",
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            },
        });
    } catch (err) {
        const timeout = err instanceof Error && err.name === "TimeoutError";
        return NextResponse.json(
            { message: timeout ? TIMEOUT_MESSAGE : OFFLINE_MESSAGE },
            { status: timeout ? 504 : 502, headers: { "Cache-Control": "no-store" } }
        );
    }
}

export { proxy as GET, proxy as HEAD, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
