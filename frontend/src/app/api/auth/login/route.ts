import { NextRequest } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { setAuthCookies } from "@/lib/auth/cookies";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";
import type { LoginRequest } from "@/lib/api/types";

export async function POST(request: NextRequest) {
    const body = await readJsonObject(request);
    if (!body) {
        return noStoreJson({ message: "Dữ liệu yêu cầu không hợp lệ" }, 400);
    }
    try {
        const data = await authApi.login(body as unknown as LoginRequest);
        await setAuthCookies(data.accessToken, data.refreshToken);

        return noStoreJson({
            userId: data.userId,
            email: data.email,
            role: data.role,
            fullName: data.fullName,
            assignedHotelId: data.assignedHotelId,
        });
    } catch (err) {
        return errorResponse(err);
    }
}
