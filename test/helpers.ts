import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FetchFn } from "../src/federal-register/client";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function fixture(name: string): unknown {
  const file = path.join(__dirname, "fixtures", name);
  return JSON.parse(readFileSync(file, "utf8")) as unknown;
}

export class MemoryCache {
  #store = new Map<string, Response>();

  async open(_cacheName: string): Promise<Cache> {
    return {
      match: async (request) => {
        const key =
          typeof request === "string" ? request : request instanceof Request ? request.url : request.href;
        const hit = this.#store.get(key);
        return hit ? hit.clone() : undefined;
      },
      put: async (request, response) => {
        const key =
          typeof request === "string" ? request : request instanceof Request ? request.url : request.href;
        this.#store.set(key, response.clone());
      },
      delete: async () => true,
    };
  }
}

const FIXTURE_ROUTES: Record<string, string> = {
  "/documents.json": "documents-search.json",
  "/agencies.json": "agencies.json",
  "/public-inspection-documents/current.json": "public-inspection.json",
};

export function createMockFederalRegisterFetch(
  options: { documentStatus?: number; failCountBeforeSuccess?: number } = {},
): FetchFn {
  let attempts = 0;
  return async (input) => {
    const url = typeof input === "string" ? input : input instanceof Request ? input.url : input.toString();
    const parsed = new URL(url);

    if (options.failCountBeforeSuccess && attempts < options.failCountBeforeSuccess) {
      attempts += 1;
      return new Response("upstream boom", { status: 502 });
    }

    const docMatch = parsed.pathname.match(/\/documents\/([^/]+)\.json$/);
    if (docMatch) {
      const status = options.documentStatus ?? 200;
      if (status !== 200) {
        return new Response("missing", { status });
      }
      return Response.json(fixture("document-detail.json"));
    }

    for (const [suffix, file] of Object.entries(FIXTURE_ROUTES)) {
      if (parsed.pathname.endsWith(suffix)) {
        return Response.json(fixture(file));
      }
    }

    return new Response("not found", { status: 404 });
  };
}

export function installWorkerGlobals(memoryCache = new MemoryCache()): void {
  const defaultCache = {
    match: (request: RequestInfo) =>
      memoryCache.open("default").then((c) => c.match(request)),
    put: (request: RequestInfo, response: Response) =>
      memoryCache.open("default").then((c) => c.put(request, response)),
  };

  Object.defineProperty(globalThis, "caches", {
    value: { default: defaultCache, open: (name: string) => memoryCache.open(name) },
    configurable: true,
  });
}

export const testExecutionContext = {
  waitUntil: () => undefined,
  passThroughOnException: () => undefined,
} as unknown as ExecutionContext;