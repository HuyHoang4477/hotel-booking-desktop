import { NextRequest, NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/api/client";
import { getAccessToken } from "@/lib/auth/session";
import { OFFLINE_MESSAGE, TIMEOUT_MESSAGE } from "@/lib/api/connection";

async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    if (!["GET", "HEAD"].includes(request.method) && request.headers.get("origin") !== "http://" + request.headers.get("host")) {
        return NextResponse.json({ message: "Origin không hợp lệ" }, { status: 403 });
    }
    const token = await getAccessToken();
    const contentType = request.headers.get("content-type") || "application/json";
    const headers = new Headers({ "Content-Type": contentType });
    const multipart = contentType.startsWith("multipart/form-data;");
    if (multipart && Number(request.headers.get("content-length")) > 3 * 1024 * 1024) {
        return NextResponse.json({ message: "Ảnh vượt quá 2 MB." }, { status: 413 });
    }
    if (token) headers.set("Authorization", `Bearer ${token}`);
    try {
        const upstream = await fetch(`${API_BASE_URL}/api/${(await params).path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`, {
            method: request.method, headers, cache: "no-store", redirect: "manual",
            signal: AbortSignal.timeout(12000),
            body: ["GET", "HEAD"].includes(request.method) ? undefined
                : multipart ? await request.arrayBuffer() : await request.text(),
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
