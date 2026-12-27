import { NextRequest } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";
import type { RegisterRequest } from "@/lib/api/types";

export async function POST(request: NextRequest) {
    const body = await readJsonObject(request);
    if (!body) {
        return noStoreJson({ message: "Dữ liệu đăng ký không hợp lệ" }, 400);
    }
    try {
        const data = await authApi.register(body as unknown as RegisterRequest);
        return noStoreJson(data, 201);
    } catch (err) {
        return errorResponse(err);
    }
}
