import type { Env, RateLimitBinding } from "./env";

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

export function resetMemoryRateLimitsForTests(): void {
  memoryBuckets.clear();
}

function memoryLimit(key: string, limit: number): { success: boolean } {
  const now = Date.now();
  const bucket = memoryBuckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    memoryBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    return { success: true };
  }
  if (bucket.count >= limit) {
    return { success: false };
  }
  bucket.count += 1;
  return { success: true };
}

export async function enforceRateLimit(
  request: Request,
  env: Env,
): Promise<Response | null> {
  const configured = Number(env.RATE_LIMIT_PER_MINUTE ?? "60");
  const limit = Number.isFinite(configured) && configured > 0 ? configured : 60;
  const clientIp =
    request.headers.get("CF-Connecting-IP") ??
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
    "anonymous";

  const binding: RateLimitBinding | undefined = env.RATE_LIMITER;
  if (binding?.limit) {
    const { success } = await binding.limit({ key: clientIp });
    if (!success) {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32000,
            message: `Rate limit exceeded (${limit} requests per minute per IP). Wait and retry, or deploy with a higher RATE_LIMIT_PER_MINUTE.`,
          },
          id: null,
        }),
        {
          status: 429,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
    return null;
  }

  const { success } = memoryLimit(clientIp, limit);
  if (!success) {
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: `Rate limit exceeded (${limit} requests per minute per IP). Wait and retry, or deploy with a higher RATE_LIMIT_PER_MINUTE.`,
        },
        id: null,
      }),
      {
        status: 429,
        headers: { "Content-Type": "application/json" },
      },
    );
  }
  return null;
}