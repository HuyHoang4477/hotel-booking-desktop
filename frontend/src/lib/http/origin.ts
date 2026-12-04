/**
 * Resolve the expected request origin supporting both HTTP (local/desktop) and HTTPS (reverse proxy).
 */
export function getExpectedOrigin(request: Request): string | null {
    const configured = process.env.APP_ORIGIN?.trim();
    if (configured) {
        try {
            return new URL(configured).origin;
        } catch {
            return null;
        }
    }
    const rawHost = (request.headers.get("x-forwarded-host") || request.headers.get("host") || "").split(",")[0].trim();
    if (!rawHost || /[\s@/?#\\]/.test(rawHost)) {
        try {
            return new URL(request.url).origin;
        } catch {
            return null;
        }
    }
    const forwardedProto = (request.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
    let proto = forwardedProto === "https" || forwardedProto === "http" ? forwardedProto : "";
    if (!proto) {
        try {
            proto = new URL(request.url).protocol.replace(":", "");
        } catch {
            proto = "http";
        }
    }
    if (proto !== "http" && proto !== "https") return null;
    try {
        return new URL(`${proto}://${rawHost}`).origin;
    } catch {
        return null;
    }
}

export function isSameOrigin(request: Request): boolean {
    const origin = request.headers.get("origin");
    const expected = getExpectedOrigin(request);
    return Boolean(origin && expected && origin === expected);
}
