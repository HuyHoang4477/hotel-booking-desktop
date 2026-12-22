import { noStoreJson } from "@/lib/api/route-helpers";

export const dynamic = "force-dynamic";

export function GET() {
    return noStoreJson({ status: "ok", app: "luxstay-desktop" });
}
