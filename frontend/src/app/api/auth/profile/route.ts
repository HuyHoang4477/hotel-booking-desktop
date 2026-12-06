import { NextRequest, NextResponse } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { getAccessToken } from "@/lib/auth/session";
import { errorResponse } from "@/lib/api/route-helpers";

export async function PUT(request: NextRequest) {
    const accessToken = await getAccessToken();
    if (!accessToken) return NextResponse.json({ message: "Chua dang nhap" }, { status: 401 });
    try {
        const body = await request.json();
        const data = await authApi.updateProfile({ fullName: body.fullName, phone: body.phone ?? "" }, accessToken);
        return NextResponse.json(data);
    } catch (err) {
        return errorResponse(err);
    }
}
