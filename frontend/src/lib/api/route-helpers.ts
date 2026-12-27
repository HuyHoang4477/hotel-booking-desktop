import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/client";

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

export function noStoreJson(body: unknown, status = 200) {
    return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
    try {
        const parsed: unknown = await request.json();
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            return null;
        }
        return parsed as Record<string, unknown>;
    } catch {
        return null;
    }
}

/** Dung trong moi Route Handler duoi app/api/**, bien loi tu backend thanh JSON response dung status. */
export function errorResponse(err: unknown) {
    if (err instanceof ApiError) {
        return noStoreJson(
            { message: err.message, fieldErrors: err.fieldErrors },
            err.status
        );
    }
    console.error("Loi khong mong doi trong Route Handler:", err);
    return noStoreJson(
        { message: "Máy chủ gặp sự cố khi xử lý yêu cầu. Vui lòng thử lại sau." },
        500
    );
}
