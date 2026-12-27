import { NextResponse } from "next/server";
import { API_BASE_URL } from "@/lib/api/client";
import type { BackendConnection } from "@/lib/api/connection";

export const dynamic = "force-dynamic";

export async function GET() {
    try {
        let response = await fetch(API_BASE_URL + "/actuator/health/readiness", {
            cache: "no-store",
            signal: AbortSignal.timeout(5000),
            redirect: "error",
        });
        if (response.status === 404) {
            response = await fetch(API_BASE_URL + "/api/hotels", {
                method: "HEAD",
                cache: "no-store",
                signal: AbortSignal.timeout(5000),
                redirect: "error",
            });
            if (response.status === 405) {
                response = await fetch(API_BASE_URL + "/api/hotels", {
                    cache: "no-store",
                    signal: AbortSignal.timeout(5000),
                    redirect: "error",
                });
            }
        }
        return connection(response.ok ? "online" : "unavailable");
    } catch {
        return connection("offline");
    }
}

function connection(state: BackendConnection) {
    return NextResponse.json(
        { state, connected: state === "online" },
        {
            status: state === "online" ? 200 : 503,
            headers: { "Cache-Control": "no-store" },
        }
    );
}
