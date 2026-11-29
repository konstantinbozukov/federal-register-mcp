import { describe, expect, it, vi } from "vitest";
import { FederalRegisterClient, cacheKeyForUrl } from "../src/federal-register/client";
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
});