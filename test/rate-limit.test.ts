import { describe, expect, it } from "vitest";
import { enforceRateLimit, resetMemoryRateLimitsForTests } from "../src/rate-limit";

describe("enforceRateLimit", () => {
  it("blocks after configured requests per minute without binding", async () => {
    resetMemoryRateLimitsForTests();
    const env = { RATE_LIMIT_PER_MINUTE: "2" };
  const req = new Request("https://example/mcp", {
      headers: { "CF-Connecting-IP": "203.0.113.10" },
    });

    expect(await enforceRateLimit(req, env)).toBeNull();
    expect(await enforceRateLimit(req, env)).toBeNull();
    const blocked = await enforceRateLimit(req, env);
    expect(blocked?.status).toBe(429);
    const body = (await blocked?.json()) as { error: { message: string } };
    expect(body.error.message.length).toBeGreaterThan(20);
  });
});