import { NextRequest, NextResponse } from "next/server";
import { decodeJwtPayload, isExpired } from "@/lib/auth/jwt";
import { getExpectedOrigin, isSameOrigin } from "@/lib/http/origin";

const rules = [
    { prefix: "/admin", roles: ["ROLE_ADMIN"] },
    { prefix: "/staff", roles: ["ROLE_STAFF", "ROLE_ADMIN"] },
    { prefix: "/desktop/profile", roles: ["ROLE_GUEST", "ROLE_STAFF", "ROLE_ADMIN"] },
    { prefix: "/book", roles: ["ROLE_GUEST", "ROLE_STAFF", "ROLE_ADMIN"] },
];

export function middleware(request: NextRequest) {
    const secret = process.env.DESKTOP_SECRET;
    if (
        process.env.DESKTOP_RUNTIME === "1" &&
        (!secret || request.headers.get("x-desktop-secret") !== secret)
    ) {
        return new NextResponse("Forbidden", { status: 403 });
    }

    if (
        request.nextUrl.pathname.startsWith("/api/") &&
        !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
        !isSameOrigin(request)
    ) {
        return NextResponse.json({ message: "Origin không hợp lệ" }, { status: 403 });
    }

    const rule = rules.find(
        (entry) =>
            request.nextUrl.pathname === entry.prefix ||
            request.nextUrl.pathname.startsWith(entry.prefix + "/")
    );
    if (!rule) return NextResponse.next();

    const token = request.cookies.get("hbs_access_token")?.value;
    const payload = token ? decodeJwtPayload(token) : null;
    if (!payload || payload.type !== "ACCESS" || isExpired(payload) || !rule.roles.includes(payload.role)) {
        const base = getExpectedOrigin(request) ?? request.url;
        const login = new URL("/login", base);
        login.searchParams.set("redirectTo", request.nextUrl.pathname + request.nextUrl.search);
        return NextResponse.redirect(login);
    }

    return NextResponse.next();
}

export const config = {
    matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
