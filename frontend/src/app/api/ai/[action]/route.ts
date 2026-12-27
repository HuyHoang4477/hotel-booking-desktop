import { getAccessToken } from "@/lib/auth/session";
import { API_BASE_URL } from "@/lib/api/client";
import { proxyAiRequest } from "@/lib/ai/gateway";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 65;

async function handle(request: Request, { params }: { params: Promise<{ action: string }> }) {
    const action = (await params).action;
    const accessToken = action === "status" ? null : await getAccessToken();
    return proxyAiRequest(request, action, {
        accessToken,
        backendUrl: API_BASE_URL,
        serviceUrl: process.env.AI_SERVICE_URL || "http://127.0.0.1:8091",
        serviceToken: process.env.AI_SERVICE_TOKEN,
    });
}

export { handle as GET, handle as POST };
