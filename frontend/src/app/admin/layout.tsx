import { redirect } from "next/navigation";
import { getVerifiedSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const session = await getVerifiedSession();
    if (!session || session.role !== "ROLE_ADMIN") {
        redirect("/login?redirectTo=/admin");
    }
    return <>{children}</>;
}
