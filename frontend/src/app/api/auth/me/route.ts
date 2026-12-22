import { getAccessToken } from "@/lib/auth/session";
import { apiFetch } from "@/lib/api/client";
import { errorResponse, noStoreJson } from "@/lib/api/route-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
    const accessToken = await getAccessToken();
    if (!accessToken) {
        return noStoreJson({ message: "Chưa đăng nhập" }, 401);
    }
    try {
        return noStoreJson(await apiFetch("/api/auth/me", { accessToken }));
    } catch (error) {
        return errorResponse(error);
    }
}
