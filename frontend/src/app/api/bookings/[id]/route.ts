import { NextRequest } from "next/server";
import { bookingApi, paymentApi } from "@/lib/api/endpoints";
import { getAccessToken } from "@/lib/auth/session";
import { errorResponse, noStoreJson, readJsonObject } from "@/lib/api/route-helpers";

export const dynamic = "force-dynamic";

function parseBookingId(raw: string): number | null {
    if (!/^\d+$/.test(raw)) return null;
    const id = Number(raw);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const accessToken = await getAccessToken();
    if (!accessToken) {
        return noStoreJson({ message: "Vui lòng đăng nhập" }, 401);
    }
    const id = parseBookingId((await params).id);
    if (!id) {
        return noStoreJson({ message: "Mã đặt phòng không hợp lệ" }, 400);
    }
    try {
        const data = await bookingApi.get(id, accessToken);
        return noStoreJson(data);
    } catch (err) {
        return errorResponse(err);
    }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const accessToken = await getAccessToken();
    if (!accessToken) {
        return noStoreJson({ message: "Vui lòng đăng nhập" }, 401);
    }
    const id = parseBookingId((await params).id);
    if (!id) {
        return noStoreJson({ message: "Mã đặt phòng không hợp lệ" }, 400);
    }
    const body = await readJsonObject(request);
    if (!body) {
        return noStoreJson({ message: "Dữ liệu yêu cầu không hợp lệ" }, 400);
    }
    try {
        if (body.action === "cancel") {
            const expectedFee =
                typeof body.expectedFee === "number" && Number.isFinite(body.expectedFee)
                    ? body.expectedFee
                    : undefined;
            const data = await bookingApi.cancel(id, accessToken, expectedFee);
            return noStoreJson(data);
        }

        if (body.action === "pay") {
            const data = await paymentApi.create(id, accessToken);
            return noStoreJson(data, 201);
        }

        return noStoreJson({ message: "Thao tác không hợp lệ" }, 400);
    } catch (err) {
        return errorResponse(err);
    }
}
