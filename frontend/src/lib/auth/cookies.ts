import { cookies } from "next/headers";
import { decodeJwtPayload } from "./jwt";

/**
 * QUAN TRONG: cac ham trong file nay chi duoc goi trong Route Handler
 * (app/api/.../route.ts) hoac Server Action ("use server") - day la 2 noi
 * DUY NHAT Next.js cho phep GHI cookie. Goi tu Server Component (page.tsx)
 * se nem loi luc runtime.
 */

export const ACCESS_TOKEN_COOKIE = "hbs_access_token";
export const REFRESH_TOKEN_COOKIE = "hbs_refresh_token";

const baseCookieOptions = {
    httpOnly: true, // JS phia trinh duyet KHONG doc duoc - chan XSS lay cap token
    secure: process.env.NODE_ENV === "production" && process.env.DESKTOP_RUNTIME !== "1", // chi gui qua HTTPS o production
    sameSite: "lax" as const,
    path: "/",
};

/** Luu access/refresh token vao httpOnly cookie, maxAge lay dung theo claim "exp" trong tung token. */
export async function setAuthCookies(accessToken: string, refreshToken: string) {
    const cookieStore = await cookies();
    const nowSeconds = Math.floor(Date.now() / 1000);

    const accessPayload = decodeJwtPayload(accessToken);
    const refreshPayload = decodeJwtPayload(refreshToken);

    cookieStore.set(ACCESS_TOKEN_COOKIE, accessToken, {
        ...baseCookieOptions,
        maxAge: accessPayload ? Math.max(accessPayload.exp - nowSeconds, 0) : 60 * 30,
    });

    cookieStore.set(REFRESH_TOKEN_COOKIE, refreshToken, {
        ...baseCookieOptions,
        maxAge: refreshPayload ? Math.max(refreshPayload.exp - nowSeconds, 0) : 60 * 60 * 24 * 7,
    });
}

export async function clearAuthCookies() {
    const cookieStore = await cookies();
    cookieStore.delete(ACCESS_TOKEN_COOKIE);
    cookieStore.delete(REFRESH_TOKEN_COOKIE);
}

export async function readRefreshToken(): Promise<string | null> {
    return (await cookies()).get(REFRESH_TOKEN_COOKIE)?.value ?? null;
}