import { cookies } from "next/headers";
import { API_BASE_URL } from "@/lib/api/client";
import { decodeJwtPayload, isExpired, type JwtPayload } from "./jwt";
import { ACCESS_TOKEN_COOKIE } from "./cookies";

export interface SessionUser {
    userId: number;
    email: string;
    role: JwtPayload["role"];
    assignedHotelId?: number;
}

/** Dung trong Server Component / Route Handler de biet ai dang dang nhap (chi doc, khong ghi). */
export async function getSession(): Promise<SessionUser | null> {
    const token = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;
    if (!token) return null;

    const payload = decodeJwtPayload(token);
    if (!payload || payload.type !== "ACCESS" || isExpired(payload)) return null;

    return { userId: payload.uid, email: payload.sub, role: payload.role, assignedHotelId: payload.hid };
}

/** Lay access token tho de gan vao header Authorization khi goi thang backend tu server (xem server-client.ts). */
export async function getAccessToken(): Promise<string | null> {
    const token = (await cookies()).get(ACCESS_TOKEN_COOKIE)?.value;
    if (!token) return null;

    const payload = decodeJwtPayload(token);
    if (!payload || isExpired(payload)) return null;

    return token;
}

/** Xác thực phiên trực tiếp với backend (/api/auth/me) cho các Server Layout bảo vệ phân quyền. */
export async function getVerifiedSession(): Promise<SessionUser | null> {
    const token = await getAccessToken();
    if (!token) return null;
    try {
        const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) return null;
        const user = (await res.json()) as Partial<SessionUser>;
        if (!user || typeof user.userId !== "number" || typeof user.email !== "string" || typeof user.role !== "string") {
            return null;
        }
        return {
            userId: user.userId,
            email: user.email,
            role: user.role as JwtPayload["role"],
            assignedHotelId: typeof user.assignedHotelId === "number" ? user.assignedHotelId : undefined,
        };
    } catch {
        return null;
    }
}