import { NextRequest } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";

export async function POST(request: NextRequest) {
    const body = await readJsonObject(request);
    if (
        !body ||
        typeof body.email !== "string" ||
        typeof body.otpCode !== "string" ||
        typeof body.newPassword !== "string"
    ) {
        return noStoreJson({ message: "Dữ liệu đặt lại mật khẩu không hợp lệ" }, 400);
    }
    try {
        return noStoreJson(
            await authApi.resetPassword({
                email: body.email.trim(),
                otpCode: body.otpCode.trim(),
                newPassword: body.newPassword,
            })
        );
    } catch (err) {
        return errorResponse(err);
    }
}
