import { boundGlobalFetch } from "../bound-fetch";
import {
  DISCLAIMER_NOTES,
  MAX_RESULT_WINDOW,
  UPSTREAM_TIMEOUT_MS,
  USER_AGENT,
} from "../constants";
import { PaginationCapError, upstreamErrorMessage } from "./errors";
import type { SearchDocumentsParams } from "./urls";
import {
  buildAgenciesUrl,
  buildDocumentUrl,
  buildDocumentsSearchUrl,
  buildPublicInspectionUrl,
  cacheKeyForUrl,
  cacheRequestForUrl,
} from "./urls";
import {
  filterAgencies,
  trimDocumentDetail,
  trimPublicInspection,
  trimSearchResult,
} from "./trim";

export type FetchFn = typeof fetch;

export interface CacheLike {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface ClientOptions {
  fetchFn?: FetchFn;
  cache?: CacheLike;
  searchCacheTtlSeconds?: number;
  agenciesCacheTtlSeconds?: number;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new Error(
      "Federal Register API returned a response that could not be parsed as JSON.",
    );
  }
}

function withNotes<T extends Record<string, unknown>>(payload: T): T & { notes: string } {
  return { ...payload, notes: DISCLAIMER_NOTES };
}

/** Build a cacheable copy whose headers can be mutated (Workers fetch clones are immutable). */
export function withCacheControl(response: Response, ttlSeconds: number): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", `public, max-age=${ttlSeconds}`);
  return new Response(response.clone().body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}


function agencyRows(body: unknown): Record<string, unknown>[] {
  const rows = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { results?: unknown }).results)
      ? ((body as { results: unknown[] }).results)
      : [];
  return rows.filter(
    (row): row is Record<string, unknown> => !!row && typeof row === "object",
  );
}



export class FederalRegisterClient {
  readonly #fetch: FetchFn;
  readonly #cache?: CacheLike;
  readonly #searchTtl: number;
  readonly #agenciesTtl: number;

  constructor(options: ClientOptions = {}) {
    this.#fetch = options.fetchFn ?? boundGlobalFetch;
    this.#cache = options.cache;
    this.#searchTtl = options.searchCacheTtlSeconds ?? 300;
    this.#agenciesTtl = options.agenciesCacheTtlSeconds ?? 3600;
  }

  assertPaginationWindow(page: number, limit: number): void {
    if (page * limit > MAX_RESULT_WINDOW) {
      throw new PaginationCapError(
        `Federal Register search returns at most ${MAX_RESULT_WINDOW} results. Your request (page ${page} × limit ${limit} = ${page * limit}) exceeds that window. Narrow published_from / published_to, add agencies, types, or a search term, then start again from page 1.`,
      );
    }
  }

  async #cachedGet(url: string, ttlSeconds: number): Promise<Response> {
    const request = new Request(url, {
      method: "GET",
      headers: { "User-Agent": USER_AGENT },
    });

    if (this.#cache) {
      const cached = await this.#cache.match(cacheRequestForUrl(url));
      if (cached) {
        return cached.clone();
      }
    }

    let lastError: Error | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
      try {
        const response = await this.#fetch(request, { signal: controller.signal });
        if (response.status >= 500 && attempt === 0) {
          continue;
        }
        if (!response.ok) {
          throw new Error(upstreamErrorMessage(response.status));
        }

        if (this.#cache) {
          await this.#cache.put(
            cacheRequestForUrl(url),
            withCacheControl(response, ttlSeconds),
          );
        }
        return response;
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("Federal Register")) {
          throw error;
        }
        lastError =
          error instanceof Error
            ? error
            : new Error(
                "Federal Register API request failed (network or timeout). Try again with a narrower query.",
              );
        if (attempt === 0) {
          continue;
        }
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastError ?? new Error("Federal Register API request failed.");
  }

  async searchDocuments(params: SearchDocumentsParams) {
    this.assertPaginationWindow(params.page, params.limit);
    const url = buildDocumentsSearchUrl(params);
    const response = await this.#cachedGet(url, this.#searchTtl);
    const body = (await readJson(response)) as Record<string, unknown>;

    const results = Array.isArray(body.results)
      ? body.results
          .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
          .map(trimSearchResult)
      : [];

    return withNotes({
      count: typeof body.count === "number" ? body.count : results.length,
      page: params.page,
      per_page: params.limit,
      description: body.description ?? null,
      results,
    });
  }

  async getDocument(documentNumber: string) {
    const url = buildDocumentUrl(documentNumber);
    const response = await this.#cachedGet(url, this.#searchTtl);
    const body = (await readJson(response)) as Record<string, unknown>;
    return withNotes({
      document: trimDocumentDetail(body),
    });
  }

  async listAgencies(query: string | undefined, limit: number) {
    const url = buildAgenciesUrl();
    const response = await this.#cachedGet(url, this.#agenciesTtl);
    const body = await readJson(response);
    // Official agencies.json is a top-level array; some wrappers use { results: [...] }.
    const agencies = agencyRows(body);

    return withNotes({
      count: agencies.length,
      returned: Math.min(limit, agencies.length),
      agencies: filterAgencies(agencies, query, limit),
    });
  }

  async listPublicInspectionDocuments(limit: number) {
    const url = buildPublicInspectionUrl();
    const response = await this.#cachedGet(url, this.#searchTtl);
    const body = (await readJson(response)) as Record<string, unknown>;
    const results = Array.isArray(body.results)
      ? body.results
          .filter((row): row is Record<string, unknown> => !!row && typeof row === "object")
          .slice(0, limit)
          .map(trimPublicInspection)
      : [];

    return withNotes({
      count: typeof body.count === "number" ? body.count : results.length,
      returned: results.length,
      results,
    });
  }
}

export { cacheKeyForUrl };