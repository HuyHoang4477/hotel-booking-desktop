import { NextRequest } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";
import type { OtpVerifyRequest } from "@/lib/api/types";

export async function POST(request: NextRequest) {
    const body = await readJsonObject(request);
    if (!body) {
        return noStoreJson({ message: "Dữ liệu xác minh không hợp lệ" }, 400);
    }
    try {
        const data = await authApi.verifyOtp(body as unknown as OtpVerifyRequest);
        return noStoreJson(data);
    } catch (err) {
        return errorResponse(err);
    }
}
