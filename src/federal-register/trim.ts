const ABSTRACT_MAX = 500;

export function truncateAbstract(
  abstract: string | null | undefined,
): { text: string | null; truncated: boolean } {
  if (abstract == null || abstract === "") {
    return { text: null, truncated: false };
  }
  if (abstract.length <= ABSTRACT_MAX) {
    return { text: abstract, truncated: false };
  }
  return { text: `${abstract.slice(0, ABSTRACT_MAX)}…`, truncated: true };
}

export interface TrimmedAgencyName {
  name: string;
  slug?: string;
}

export function trimSearchResult(doc: Record<string, unknown>): Record<string, unknown> {
  const { text: abstract, truncated } = truncateAbstract(
    typeof doc.abstract === "string" ? doc.abstract : undefined,
  );

  const agencies = Array.isArray(doc.agencies)
    ? doc.agencies
        .map((entry) => {
          if (entry && typeof entry === "object" && "name" in entry) {
            const name = (entry as { name?: unknown }).name;
            return typeof name === "string" ? name : null;
          }
          return null;
        })
        .filter((name): name is string => name != null)
    : [];

  const out: Record<string, unknown> = {
    document_number: doc.document_number,
    title: doc.title,
    type: doc.type,
    agencies,
    publication_date: doc.publication_date,
    html_url: doc.html_url,
    pdf_url: doc.pdf_url,
    abstract,
  };
  if (truncated) {
    out.abstract_truncated = true;
  }
  return out;
}

export function trimDocumentDetail(
  doc: Record<string, unknown>,
): Record<string, unknown> {
  const { text: abstract, truncated } = truncateAbstract(
    typeof doc.abstract === "string" ? doc.abstract : undefined,
  );

  const agencies = Array.isArray(doc.agencies)
    ? doc.agencies
        .map((entry) => {
          if (entry && typeof entry === "object") {
            const row = entry as Record<string, unknown>;
            const name = typeof row.name === "string" ? row.name : undefined;
            const slug = typeof row.slug === "string" ? row.slug : undefined;
            if (!name) return null;
            return slug ? { name, slug } : { name };
          }
          return null;
        })
        .filter((row): row is TrimmedAgencyName => row != null)
    : [];

  const out: Record<string, unknown> = {
    document_number: doc.document_number,
    title: doc.title,
    type: doc.type,
    abstract,
    agencies,
    publication_date: doc.publication_date,
    html_url: doc.html_url,
    pdf_url: doc.pdf_url,
    effective_on: doc.effective_on ?? null,
    comments_close_on: doc.comments_close_on ?? null,
    comment_url: doc.comment_url ?? null,
    dates: doc.dates ?? null,
    action: doc.action ?? null,
  };
  if (truncated) {
    out.abstract_truncated = true;
  }
  return out;
}

export function trimAgency(agency: Record<string, unknown>): Record<string, unknown> {
  return {
    id: agency.id,
    name: agency.name,
    short_name: agency.short_name ?? null,
    slug: agency.slug,
    url: agency.url ?? null,
    parent_id: agency.parent_id ?? null,
  };
}

export function trimPublicInspection(
  doc: Record<string, unknown>,
): Record<string, unknown> {
  return {
    document_number: doc.document_number,
    title: doc.title,
    agency_names: doc.agency_names ?? [],
    filing_date: doc.filing_date ?? null,
    publication_date: doc.publication_date ?? null,
    document_type: doc.document_type ?? doc.type ?? null,
    pdf_url: doc.pdf_url ?? doc.public_inspection_pdf_url ?? null,
    html_url: doc.html_url ?? null,
  };
}

export function filterAgencies(
  agencies: Record<string, unknown>[],
  query: string | undefined,
  limit: number,
): Record<string, unknown>[] {
  const q = query?.trim().toLowerCase();
  const filtered = q
    ? agencies.filter((agency) => {
        const name = String(agency.name ?? "").toLowerCase();
        const shortName = String(agency.short_name ?? "").toLowerCase();
        const slug = String(agency.slug ?? "").toLowerCase();
        return name.includes(q) || shortName.includes(q) || slug.includes(q);
      })
    : agencies;

  return filtered.slice(0, limit).map(trimAgency);
}