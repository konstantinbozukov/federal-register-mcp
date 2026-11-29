import { createMcpHandler } from "agents/mcp/server";
import { boundGlobalFetch } from "./bound-fetch";
import type { Env } from "./env";
import { FederalRegisterClient } from "./federal-register/client";
import { createFederalRegisterMcpServer } from "./mcp/server";
import { enforceRateLimit } from "./rate-limit";

export function createServerFactory(client?: FederalRegisterClient) {
  return () => {
    const upstream =
      client ??
      new FederalRegisterClient({
        cache: caches.default,
        fetchFn: boundGlobalFetch,
      });
    return createFederalRegisterMcpServer(upstream);
  };
}

const mcpHandler = createMcpHandler(createServerFactory(), { route: "/mcp" });

export function createFetchHandler() {
  return async (
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> => {
    const url = new URL(request.url);

    if (url.pathname !== "/mcp" && url.pathname !== "/") {
      return new Response("Not found", { status: 404 });
    }

    if (url.pathname === "/") {
      return new Response(
        "federal-register-mcp — POST /mcp (Streamable HTTP MCP). Unofficial; not affiliated with NARA, OFR, or GPO.",
        {
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        },
      );
    }

    const rateLimited = await enforceRateLimit(request, env);
    if (rateLimited) {
      return rateLimited;
    }

    return mcpHandler(request, env, ctx);
  };
}

const fetchHandler = createFetchHandler();

export default {
  fetch: fetchHandler,
} satisfies ExportedHandler<Env>;