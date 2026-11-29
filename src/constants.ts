export const UPSTREAM_BASE = "https://www.federalregister.gov/api/v1";
export const USER_AGENT =
  "federal-register-mcp (+https://github.com/konstantinbozukov/federal-register-mcp)";

export const DISCLAIMER_NOTES =
  "Unofficial convenience copy only — not legal notice. Verify against the official edition on govinfo.gov.";

export const MAX_RESULT_WINDOW = 2000;
export const UPSTREAM_TIMEOUT_MS = 10_000;

export const DOCUMENT_NUMBER_RE = /^[0-9A-Za-z-]{5,20}$/;

export const DOCUMENT_TYPES = [
  "RULE",
  "PRORULE",
  "NOTICE",
  "PRESDOCU",
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const SEARCH_ORDERS = ["newest", "oldest", "relevance"] as const;
export type SearchOrder = (typeof SEARCH_ORDERS)[number];

export const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
} as const;