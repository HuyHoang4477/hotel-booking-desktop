import { clearAuthCookies } from "@/lib/auth/cookies";
import { noStoreJson } from "@/lib/api/route-helpers";

export async function POST() {
    await clearAuthCookies();
    return noStoreJson({ message: "Đăng xuất thành công" });
}
