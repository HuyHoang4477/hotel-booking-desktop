import { NextRequest } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { setAuthCookies } from "@/lib/auth/cookies";
import { getAccessToken } from "@/lib/auth/session";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";

export async function POST(request: NextRequest) {
    const accessToken = await getAccessToken();
    if (!accessToken) return noStoreJson({ message: "Chưa đăng nhập" }, 401);
    const body = await readJsonObject(request);
    if (!body || typeof body.currentPassword !== "string" || typeof body.newPassword !== "string") {
        return noStoreJson({ message: "Dữ liệu đổi mật khẩu không hợp lệ" }, 400);
    }
    try {
        const data = await authApi.changePassword(
            { currentPassword: body.currentPassword, newPassword: body.newPassword },
            accessToken
        );
        // Token cũ bị vô hiệu sau khi đổi mật khẩu; lưu token mới cho phiên hiện tại.
        await setAuthCookies(data.accessToken, data.refreshToken);
        return noStoreJson({ message: "Đổi mật khẩu thành công" });
    } catch (err) {
        return errorResponse(err);
    }
}
