import { bookingApi } from "@/lib/api/endpoints";
import { getAccessToken } from "@/lib/auth/session";
import { errorResponse, noStoreJson } from "@/lib/api/route-helpers";

export const dynamic = "force-dynamic";

export async function GET() {
    const accessToken = await getAccessToken();
    if (!accessToken) {
        return noStoreJson({ message: "Vui lòng đăng nhập" }, 401);
    }
    try {
        const data = await bookingApi.myBookings(accessToken);
        return noStoreJson(data);
    } catch (err) {
        return errorResponse(err);
    }
}
