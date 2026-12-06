import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
    const session = await getVerifiedSession();
    if (!session || !["ROLE_STAFF", "ROLE_ADMIN"].includes(session.role)) {
        redirect("/login?redirectTo=/staff");
    }
    return <>{children}</>;
}
