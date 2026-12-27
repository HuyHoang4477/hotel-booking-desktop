import { NextRequest } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";

export async function POST(request: NextRequest) {
    const body = await readJsonObject(request);
    if (!body || typeof body.email !== "string" || !body.email.trim()) {
        return noStoreJson({ message: "Email không hợp lệ" }, 400);
    }
    try {
        return noStoreJson(await authApi.forgotPassword(body.email.trim()));
    } catch (err) {
        return errorResponse(err);
    }
}
