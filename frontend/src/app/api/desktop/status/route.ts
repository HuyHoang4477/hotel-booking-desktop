import { NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/api/client";
import type { BackendConnection } from "@/lib/api/connection";

export const dynamic = "force-dynamic";

export async function GET() {
    const options = { cache: "no-store", signal: AbortSignal.timeout(7000), redirect: "error" } as const;
    try {
        let response = await fetch(API_BASE_URL + "/actuator/health/readiness", options);
        if (response.status === 404) {
            response = await fetch(API_BASE_URL + "/api/hotels", options);
        }
        return connection(response.ok ? "online" : "unavailable");
    } catch {
        return connection("offline");
    }
}

function connection(state: BackendConnection) {
    return NextResponse.json({ state, connected: state === "online" }, {
        status: state === "online" ? 200 : 503,
        headers: { "Cache-Control": "no-store" },
    });
}
