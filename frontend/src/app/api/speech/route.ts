import { getCurrentUser } from "@/lib/auth";
import { checkRateLimit, rateLimitResponse } from "@/lib/rateLimit";

export const maxDuration = 60;

/**
 * Proxy from the browser to the Python speech backend (Modules 2 and 5).
 * - GET /api/speech: lightweight health / cold-start pre-warm check.
 * - POST /api/speech: forwards recorded audio with optional shared backend secret.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ detail: "Unauthorized", error: "Unauthorized" }, { status: 401 });
  }

  const backend = (process.env.FASTAPI_BACKEND_URL ?? "http://localhost:8000").replace(/\/+$/, "");
  try {
    const upstream = await fetch(`${backend}/health`, {
      method: "GET",
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (!upstream.ok) {
      return Response.json({ status: "degraded" }, { status: 503 });
    }
    const data = await upstream.json().catch(() => ({ status: "ok" }));
    return Response.json(data, { status: 200 });
  } catch {
    return Response.json({ status: "unreachable" }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ detail: "Unauthorized", error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`speech:${user.id}`, 40, 5 * 60_000);
  if (!rl.allowed) {
    return rateLimitResponse(rl.retryAfterSec);
  }

  const backend = (process.env.FASTAPI_BACKEND_URL ?? "http://localhost:8000").replace(/\/+$/, "");
  const secret = process.env.SPEECH_API_SECRET?.trim();
  const headers: Record<string, string> = {};
  if (secret) {
    headers["X-Backend-Secret"] = secret;
  }

  try {
    const form = await req.formData();
    const upstream = await fetch(`${backend}/analyze-speech`, {
      method: "POST",
      headers,
      body: form,
      signal: AbortSignal.timeout(120_000),
    });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      return Response.json(
        { detail: "Speech analysis timed out. Please try a shorter recording." },
        { status: 504 }
      );
    }
    return Response.json(
      { detail: "Speech analysis service is temporarily unavailable. Please try again in a moment." },
      { status: 502 }
    );
  }
}
