import { NextRequest } from "next/server";
import { bookingApi } from "@/lib/api/endpoints";
import { getAccessToken } from "@/lib/auth/session";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";
import type { HoldBookingRequest } from "@/lib/api/types";

export async function POST(request: NextRequest) {
    const accessToken = await getAccessToken();
    if (!accessToken) {
        return noStoreJson({ message: "Vui lòng đăng nhập" }, 401);
    }
    const body = await readJsonObject(request);
    if (!body) {
        return noStoreJson({ message: "Dữ liệu đặt phòng không hợp lệ" }, 400);
    }
    try {
        const data = await bookingApi.hold(body as unknown as HoldBookingRequest, accessToken);
        return noStoreJson(data, 201);
    } catch (err) {
        return errorResponse(err);
    }
}
