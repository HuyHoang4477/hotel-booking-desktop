import { NextRequest, NextResponse } from "next/server";
import { authApi } from "@/lib/api/endpoints";
import { errorResponse } from "@/lib/api/route-helpers";

export async function POST(request: NextRequest) {
    try {
        const { email } = await request.json();
        return NextResponse.json(await authApi.forgotPassword(email));
    } catch (err) {
        return errorResponse(err);
    }
}
