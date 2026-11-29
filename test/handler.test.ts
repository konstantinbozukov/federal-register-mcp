import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFetchHandler, createServerFactory } from "../src/index";
import { FederalRegisterClient, type FetchFn } from "../src/federal-register/client";
import { resetMemoryRateLimitsForTests } from "../src/rate-limit";
import {
  formatResultsTable,
  runPreflight,
  type PreflightResult,
} from "../scripts/preflight-lib.mjs";
import {
  createMockFederalRegisterFetch,
  installWorkerGlobals,
  testExecutionContext,
} from "./helpers";
import { readMcpJson } from "./mcp-response";

function createInProcessMcpFetch(
  handler: ReturnType<typeof createFetchHandler>,
) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const request = new Request(url, init);
    const env = { RATE_LIMIT_PER_MINUTE: "1000" };
    return handler(request, env, testExecutionContext);
  };
}

describe("Worker MCP handler", () => {
  beforeEach(() => {
    resetMemoryRateLimitsForTests();
    installWorkerGlobals();
  });

  it("runs preflight checks against in-process handler", async () => {
    vi.stubGlobal("fetch", createMockFederalRegisterFetch());
    const handler = createFetchHandler();
    const localFetch = createInProcessMcpFetch(handler);
    const results = await runPreflight({
      url: "https://worker.test/mcp",
      fetch: localFetch,
      auth: "none",
      sample: JSON.stringify({
        tool: "list_agencies",
        arguments: { query: "environmental", limit: 2 },
      }),
    });

    expect(results.some((r: PreflightResult) => r.level === "fail")).toBe(false);
    expect(formatResultsTable(results)).toMatch(/tools\/list/);
  });

  it("returns tools with read-only annotations", async () => {
    const handler = createFetchHandler();
    const init = await localPost(handler, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "test", version: "0.1.0" },
      },
    });
    const sessionId = init.headers.get("mcp-session-id") ?? undefined;
    const list = await localPost(
      handler,
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      },
      sessionId,
    );
    const body = (await readMcpJson(list)) as {
      result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] };
    };
    expect(body.result.tools).toHaveLength(4);
    for (const tool of body.result.tools) {
      expect(tool.annotations.readOnlyHint).toBe(true);
    }
  });

  it("injects mocked upstream only through injectable client factory", async () => {
    vi.stubGlobal(
      "fetch",
      createMockFederalRegisterFetch(),
    );
    installWorkerGlobals();
    const handler = createFetchHandler();
    const factory = createServerFactory(
      new FederalRegisterClient({ fetchFn: createMockFederalRegisterFetch() }),
    );
    expect(factory).toBeTypeOf("function");
    const post = await localPost(handler, {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: {
        name: "search_documents",
        arguments: { limit: 1, page: 1, order: "newest", term: "water" },
      },
    });
    const json = (await readMcpJson(post)) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    expect(json.result.isError).not.toBe(true);
    const payload = JSON.parse(json.result.content[0]?.text ?? "{}") as {
      notes: string;
      results: unknown[];
    };
    expect(payload.notes).toMatch(/unofficial/i);
    expect(payload.results.length).toBeGreaterThan(0);
  });
});

async function localPost(
  handler: ReturnType<typeof createFetchHandler>,
  body: unknown,
  sessionId?: string,
) {
  const headers: Record<string, string> = {
    Accept: "application/json, text/event-stream",
    "Content-Type": "application/json",
  };
  if (sessionId) headers["mcp-session-id"] = sessionId;
  const request = new Request("https://worker.test/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return handler(request, { RATE_LIMIT_PER_MINUTE: "1000" }, testExecutionContext);
}
function createWorkersStyleFetch(impl: FetchFn): FetchFn {
  return function workersFetch(
    this: unknown,
    input: RequestInfo | URL,
    init?: RequestInit,
  ) {
    // Workers throws when the extracted `fetch` is called with a non-global `this`
    // (as happens with `this.#fetch(...)` if fetchFn was the bare fetch identifier).
    if (this != null && this !== globalThis) {
      throw new TypeError(
        "Illegal invocation: function called with incorrect `this` reference.",
      );
    }
    return impl(input, init);
  };
}

describe("Workers fetch this-binding", () => {
  beforeEach(() => {
    resetMemoryRateLimitsForTests();
    installWorkerGlobals();
  });

  it("reproduces illegal invocation when an unbound fetch is passed as fetchFn", async () => {
    const workersFetch = createWorkersStyleFetch(createMockFederalRegisterFetch());
    const client = new FederalRegisterClient({ fetchFn: workersFetch });
    await expect(client.listAgencies(undefined, 1)).rejects.toThrow(/Illegal invocation/);
  });

  it("default factory binds global fetch so tool calls succeed", async () => {
    vi.stubGlobal("fetch", createWorkersStyleFetch(createMockFederalRegisterFetch()));
    const handler = createFetchHandler();
    const post = await localPost(handler, {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: {
        name: "list_agencies",
        arguments: { query: "environmental", limit: 3 },
      },
    });
    const json = (await readMcpJson(post)) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    expect(json.result.isError).not.toBe(true);
    const payload = JSON.parse(json.result.content[0]?.text ?? "{}") as {
      agencies?: unknown[];
    };
    expect(Array.isArray(payload.agencies)).toBe(true);
    expect(payload.agencies?.length).toBeGreaterThan(0);
  });
});
