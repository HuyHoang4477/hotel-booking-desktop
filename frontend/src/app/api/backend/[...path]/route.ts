import { NextRequest, NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/api/client";
import { getAccessToken } from "@/lib/auth/session";

const ALLOWED_PREFIXES = new Set([
    "auth",
    "hotels",
    "room-types",
    "rooms",
    "availability",
    "bookings",
    "payments",
    "admin",
    "reports",
]);
const MAX_BODY_BYTES = 1_048_576;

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
    if (!["GET", "HEAD"].includes(request.method) && request.headers.get("origin") !== "http://" + request.headers.get("host")) {
        return NextResponse.json({ message: "Origin không hợp lệ" }, { status: 403 });
    }
    const safePath = sanitizeSegments((await params).path);
    if (!safePath) {
        return NextResponse.json({ message: "Đường dẫn API không hợp lệ" }, { status: 400 });
    }
    const token = await getAccessToken();
    const headers = new Headers({ Accept: "application/json" });
    if (!["GET", "HEAD"].includes(request.method)) {
        headers.set("Content-Type", "application/json");
    }
    if (token) headers.set("Authorization", `Bearer ${token}`);
    let body: string | undefined;
    if (!["GET", "HEAD"].includes(request.method)) {
        body = await request.text();
        if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
            return NextResponse.json({ message: "Dữ liệu yêu cầu quá lớn" }, { status: 413 });
        }
    }
    try {
        const upstream = await fetch(`${API_BASE_URL}/api/${safePath.map(encodeURIComponent).join("/")}${request.nextUrl.search}`, {
            method: request.method, headers, cache: "no-store", redirect: "error",
            body,
        });
        const rawContentType = upstream.headers.get("content-type") || "application/json";
        const safeContentType = /^application\/([a-z0-9.+-]+\+)?json\b/i.test(rawContentType)
            ? rawContentType
            : "application/json; charset=utf-8";
        return new NextResponse(upstream.status === 204 ? null : await upstream.text(), {
            status: upstream.status,
            headers: {
                "Content-Type": safeContentType,
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "no-store",
            },
        });
    } catch {
        return NextResponse.json({ message: "Không thể kết nối backend" }, { status: 502 });
    }
}
export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
