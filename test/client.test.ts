import { describe, expect, it, vi } from "vitest";
import { FederalRegisterClient, cacheKeyForUrl, withCacheControl } from "../src/federal-register/client";
import { PaginationCapError } from "../src/federal-register/errors";
import { createMockFederalRegisterFetch } from "./helpers";

describe("FederalRegisterClient", () => {
  it("throws pagination cap error when page*limit exceeds 2000", () => {
    const client = new FederalRegisterClient({ fetchFn: createMockFederalRegisterFetch() });
    expect(() => client.assertPaginationWindow(101, 20)).toThrow(PaginationCapError);
  });

  it("retries once on upstream 5xx then succeeds", async () => {
    const client = new FederalRegisterClient({
      fetchFn: createMockFederalRegisterFetch({ failCountBeforeSuccess: 1 }),
    });
    const result = await client.searchDocuments({
      order: "newest",
      limit: 1,
      page: 1,
    });
    expect(result.results).toHaveLength(1);
  });

  it("maps upstream 404 to actionable message without raw body", async () => {
    const client = new FederalRegisterClient({
      fetchFn: createMockFederalRegisterFetch({ documentStatus: 404 }),
    });
    await expect(client.getDocument("2026-missing")).rejects.toThrow(
      /Federal Register API returned HTTP 404/,
    );
  });

  it("includes unofficial notes on every response", async () => {
    const client = new FederalRegisterClient({
      fetchFn: createMockFederalRegisterFetch(),
    });
    const result = await client.listAgencies(undefined, 5);
    expect(result.notes).toMatch(/not legal notice/i);
    expect(result.notes).toMatch(/govinfo\.gov/i);
  });

  it("uses stable cache keys derived from URL", async () => {
    const key = cacheKeyForUrl("https://www.federalregister.gov/api/v1/agencies.json");
    expect(key).toBe("GET https://www.federalregister.gov/api/v1/agencies.json");
    const store = new Map<string, Response>();
    const cache = {
      match: async (req: Request) => store.get(req.url)?.clone(),
      put: async (req: Request, res: Response) => {
        store.set(req.url, res.clone());
      },
    };
    const fetchFn = vi.fn(createMockFederalRegisterFetch());
    const client = new FederalRegisterClient({ fetchFn, cache });
    await client.listAgencies(undefined, 1);
    expect([...store.keys()][0]).toContain("federal-register-mcp-cache.invalid");
  });

  it("stores responses in provided cache", async () => {
    const store = new Map<string, Response>();
    const cache = {
      match: async (req: Request) => {
        const hit = store.get(req.url);
        return hit?.clone();
      },
      put: async (req: Request, res: Response) => {
        store.set(req.url, res.clone());
      },
    };

    const fetchFn = vi.fn(createMockFederalRegisterFetch());
    const client = new FederalRegisterClient({ fetchFn, cache });
    await client.listAgencies("epa", 1);
    await client.listAgencies("epa", 1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(store.size).toBeGreaterThan(0);
  });


  it("parses official agencies.json as a top-level array and filters labor", async () => {
    const official = [
      {
        id: 145,
        name: "Environmental Protection Agency",
        short_name: "EPA",
        slug: "environmental-protection-agency",
        agency_url: "https://www.federalregister.gov/agencies/environmental-protection-agency",
        parent_id: null,
      },
      {
        id: 202,
        name: "Labor Department",
        short_name: "DOL",
        slug: "labor-department",
        agency_url: "https://www.federalregister.gov/agencies/labor-department",
        parent_id: null,
      },
      {
        id: 203,
        name: "National Labor Relations Board",
        short_name: "NLRB",
        slug: "national-labor-relations-board",
        agency_url: "https://www.federalregister.gov/agencies/national-labor-relations-board",
        parent_id: null,
      },
    ];
    const fetchFn = async () =>
      new Response(JSON.stringify(official), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    const client = new FederalRegisterClient({ fetchFn });
    const result = await client.listAgencies("labor", 5);
    expect(result.count).toBe(3);
    expect(result.agencies).toHaveLength(2);
    expect(result.agencies.map((a) => a.name)).toEqual([
      "Labor Department",
      "National Labor Relations Board",
    ]);
    expect(result.notes).toMatch(/not legal notice/i);
  });

  it("still accepts a wrapped { results } agencies payload", async () => {
    const fetchFn = createMockFederalRegisterFetch();
    const client = new FederalRegisterClient({ fetchFn });
    const result = await client.listAgencies("environmental", 5);
    expect(result.count).toBeGreaterThan(0);
    expect(result.agencies.some((a) => String(a.name).includes("Environmental"))).toBe(true);
  });

  it("copies immutable fetch headers onto a mutable cache Response", async () => {
    const src = makeImmutableHeadersResponse(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        statusText: "OK",
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(() => src.headers.set("Cache-Control", "no-store")).toThrow(
      /Can't modify immutable headers/,
    );
    const cached = withCacheControl(src, 300);
    expect(cached.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(cached.headers.get("Content-Type")).toMatch(/application\/json/);
    expect(await cached.json()).toEqual({ ok: true });
  });

  it("caches a Workers-style immutable-header response without throwing", async () => {
    const store = new Map<string, Response>();
    const cache = {
      match: async (req: Request) => store.get(req.url)?.clone(),
      put: async (req: Request, res: Response) => {
        store.set(req.url, res.clone());
      },
    };
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const mutable = await createMockFederalRegisterFetch()(input, init);
      return makeImmutableHeadersResponse(mutable);
    });
    const client = new FederalRegisterClient({ fetchFn, cache });
    const first = await client.listAgencies(undefined, 2);
    const second = await client.listAgencies(undefined, 2);
    expect(first.agencies.length).toBeGreaterThan(0);
    expect(second.agencies).toEqual(first.agencies);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const cached = [...store.values()][0];
    expect(cached).toBeDefined();
    expect(cached?.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });
});

function makeImmutableHeadersResponse(response: Response): Response {
  const guard = () => {
    throw new TypeError("Can't modify immutable headers.");
  };
  const lock = (res: Response): Response => {
    res.headers.set = guard;
    res.headers.append = guard;
    res.headers.delete = guard;
    const origClone = res.clone.bind(res);
    res.clone = () => lock(origClone());
    return res;
  };
  return lock(response);
}
