import { NextRequest, NextResponse } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { setAuthCookies } from "@/lib/auth/cookies";
import { getAccessToken } from "@/lib/auth/session";
import { errorResponse } from "@/lib/api/route-helpers";

export async function POST(request: NextRequest) {
    const accessToken = await getAccessToken();
    if (!accessToken) return NextResponse.json({ message: "Chua dang nhap" }, { status: 401 });
    try {
        const body = await request.json();
        const data = await authApi.changePassword(
            { currentPassword: body.currentPassword, newPassword: body.newPassword }, accessToken);
        // Token cu bi vo hieu sau khi doi mat khau; luu token moi cho phien hien tai.
        await setAuthCookies(data.accessToken, data.refreshToken);
        return NextResponse.json({ message: "Doi mat khau thanh cong" });
    } catch (err) {
        return errorResponse(err);
    }
}
