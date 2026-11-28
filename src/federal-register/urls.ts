import type { DocumentType, SearchOrder } from "../constants";
import { UPSTREAM_BASE } from "../constants";

export interface SearchDocumentsParams {
  term?: string;
  types?: DocumentType[];
  agencies?: string[];
  publishedFrom?: string;
  publishedTo?: string;
  order: SearchOrder;
  limit: number;
  page: number;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function validateIsoDate(
  label: string,
  value: string | undefined,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!DATE_RE.test(value)) {
    throw new Error(
      `${label} must be a calendar date in YYYY-MM-DD format (e.g. 2026-01-15).`,
    );
  }
  return value;
}

export function buildDocumentsSearchUrl(params: SearchDocumentsParams): string {
  const url = new URL(`${UPSTREAM_BASE}/documents.json`);

  if (params.term) {
    url.searchParams.append("conditions[term]", params.term);
  }
  for (const type of params.types ?? []) {
    url.searchParams.append("conditions[type][]", type);
  }
  for (const agency of params.agencies ?? []) {
    url.searchParams.append("conditions[agencies][]", agency);
  }
  if (params.publishedFrom) {
    url.searchParams.set(
      "conditions[publication_date][gte]",
      params.publishedFrom,
    );
  }
  if (params.publishedTo) {
    url.searchParams.set(
      "conditions[publication_date][lte]",
      params.publishedTo,
    );
  }

  url.searchParams.set("order", params.order);
  url.searchParams.set("per_page", String(params.limit));
  url.searchParams.set("page", String(params.page));

  const fields = [
    "document_number",
    "title",
    "type",
    "abstract",
    "agencies",
    "publication_date",
    "html_url",
    "pdf_url",
  ];
  for (const field of fields) {
    url.searchParams.append("fields[]", field);
  }

  return url.toString();
}

export function buildDocumentUrl(documentNumber: string): string {
  return `${UPSTREAM_BASE}/documents/${encodeURIComponent(documentNumber)}.json`;
}

export function buildAgenciesUrl(): string {
  const url = new URL(`${UPSTREAM_BASE}/agencies.json`);
  url.searchParams.set("per_page", "1000");
  return url.toString();
}

export function buildPublicInspectionUrl(): string {
  return `${UPSTREAM_BASE}/public-inspection-documents/current.json`;
}

export function cacheKeyForUrl(url: string): string {
  return `GET ${url}`;
}

export function cacheRequestForUrl(url: string): Request {
  return new Request(
    `https://federal-register-mcp-cache.invalid/${encodeURIComponent(cacheKeyForUrl(url))}`,
    { method: "GET" },
  );
}