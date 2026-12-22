import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import { readRefreshToken, setAuthCookies, clearAuthCookies } from "@/lib/auth/cookies";
import { errorResponse, noStoreJson } from "@/lib/api/route-helpers";

export async function POST() {
    try {
        const refreshToken = await readRefreshToken();
        if (!refreshToken) {
            return noStoreJson({ message: "Không có refresh token" }, 401);
        }

        const data = await authApi.refresh(refreshToken);
        await setAuthCookies(data.accessToken, data.refreshToken);

        return noStoreJson({
            userId: data.userId,
            email: data.email,
            role: data.role,
            fullName: data.fullName,
            assignedHotelId: data.assignedHotelId,
        });
    } catch (err) {
        // Only clear session cookies when the backend explicitly rejects the refresh token,
        // never on temporary network / 5xx / timeout errors.
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
            await clearAuthCookies();
        }
        return errorResponse(err);
    }
}
