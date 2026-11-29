export class PaginationCapError extends Error {
  readonly code = "PAGINATION_CAP" as const;
}

export function upstreamErrorMessage(status: number): string {
  return `Federal Register API returned HTTP ${status}. Try again later or narrow your query (date range, agencies, or search term).`;
}