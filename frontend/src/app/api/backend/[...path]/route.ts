import { NextRequest, NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/api/client";
import { getAccessToken } from "@/lib/auth/session";
import { OFFLINE_MESSAGE, TIMEOUT_MESSAGE } from "@/lib/api/connection";
import { isSameOrigin } from "@/lib/http/origin";

const ALLOWED_PREFIXES = new Set([
    "auth",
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

function sanitizeSegments(segments: string[]): string[] | null {
    if (!segments || segments.length === 0) return null;
    if (!ALLOWED_PREFIXES.has(segments[0])) return null;
    for (const seg of segments) {
        if (!seg || seg === "." || seg === ".." || seg.includes("/") || seg.includes("\\") || seg.includes("\0")) {
            return null;
        }
    }
    return segments;
}

async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    if (!["GET", "HEAD"].includes(request.method) && !isSameOrigin(request)) {
        return NextResponse.json({ message: "Origin không hợp lệ" }, { status: 403 });
    }
    const safePath = sanitizeSegments((await params).path);
    if (!safePath) {
        return NextResponse.json({ message: "Đường dẫn API không hợp lệ" }, { status: 400 });
    }
    const token = await getAccessToken();
    const contentType = request.headers.get("content-type") || "application/json";
    const headers = new Headers({ "Content-Type": contentType });
    const multipart = contentType.startsWith("multipart/form-data;");
    if (multipart && Number(request.headers.get("content-length")) > MAX_MULTIPART_BYTES) {
        return NextResponse.json({ message: "Ảnh vượt quá 2 MB." }, { status: 413 });
    }
    if (token) headers.set("Authorization", `Bearer ${token}`);
    let body: BodyInit | undefined;
    if (!["GET", "HEAD"].includes(request.method)) {
        if (multipart) {
            const buffer = await request.arrayBuffer();
            if (buffer.byteLength > MAX_MULTIPART_BYTES) {
                return NextResponse.json({ message: "Ảnh vượt quá 2 MB." }, { status: 413 });
            }
            body = buffer;
        } else {
            const text = await request.text();
            if (Buffer.byteLength(text, "utf8") > MAX_BODY_BYTES) {
                return NextResponse.json({ message: "Dữ liệu yêu cầu quá lớn" }, { status: 413 });
            }
            body = text;
        }
    }
    try {
        const upstream = await fetch(`${API_BASE_URL}/api/${safePath.map(encodeURIComponent).join("/")}${request.nextUrl.search}`, {
            method: request.method, headers, cache: "no-store", redirect: "error",
            signal: AbortSignal.timeout(12000),
            body,
        });
        return new NextResponse(upstream.status === 204 ? null : upstream.body, {
            status: upstream.status,
            headers: {
                "Content-Type": upstream.headers.get("content-type") || "application/json",
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            },
        });
    } catch (err) {
        const timeout = err instanceof Error && err.name === "TimeoutError";
        return NextResponse.json({ message: timeout ? TIMEOUT_MESSAGE : OFFLINE_MESSAGE }, {
            status: timeout ? 504 : 502,
        });
    }
}
export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
