import { NextRequest } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { getAccessToken } from "@/lib/auth/session";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";

export async function PUT(request: NextRequest) {
    const accessToken = await getAccessToken();
    if (!accessToken) return noStoreJson({ message: "Chưa đăng nhập" }, 401);
    const body = await readJsonObject(request);
    if (!body || typeof body.fullName !== "string") {
        return noStoreJson({ message: "Dữ liệu hồ sơ không hợp lệ" }, 400);
    }
    try {
        const phone = typeof body.phone === "string" ? body.phone.trim() : "";
        const data = await authApi.updateProfile({ fullName: body.fullName.trim(), phone }, accessToken);
        return noStoreJson(data);
    } catch (err) {
        return errorResponse(err);
    }
}
