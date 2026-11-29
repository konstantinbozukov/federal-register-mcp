import { describe, expect, it } from "vitest";
import {
  filterAgencies,
  truncateAbstract,
  trimDocumentDetail,
  trimSearchResult,
} from "../src/federal-register/trim";

describe("truncateAbstract", () => {
  it("marks long abstracts as truncated at 500 chars", () => {
    const long = "x".repeat(600);
    const { text, truncated } = truncateAbstract(long);
    expect(truncated).toBe(true);
    expect(text).toHaveLength(501);
  });
});

describe("trimSearchResult", () => {
  it("keeps agency names and flags abstract truncation", () => {
    const row = trimSearchResult({
      document_number: "2026-1",
      title: "T",
      type: "Rule",
      abstract: "a".repeat(800),
      agencies: [{ name: "EPA" }],
      publication_date: "2026-01-01",
      html_url: "https://example/html",
      pdf_url: "https://example/pdf",
    });
    expect(row.agencies).toEqual(["EPA"]);
    expect(row.abstract_truncated).toBe(true);
  });
});

describe("trimDocumentDetail", () => {
  it("includes comment fields when present", () => {
    const row = trimDocumentDetail({
      document_number: "2026-9",
      title: "Title",
      type: "Rule",
      agencies: [{ name: "EPA", slug: "epa" }],
      comment_url: "https://regulations.gov/comment",
      comments_close_on: "2026-12-01",
      effective_on: "2027-01-01",
    });
    expect(row.comment_url).toBe("https://regulations.gov/comment");
    expect(row.comments_close_on).toBe("2026-12-01");
  });
});

describe("filterAgencies", () => {
  it("filters by slug case-insensitively and enforces limit", () => {
    const agencies = [
      {
        id: 1,
        name: "Environmental Protection Agency",
        short_name: "EPA",
        slug: "environmental-protection-agency",
      },
      { id: 2, name: "Other", slug: "other" },
    ];
    const out = filterAgencies(agencies, "EPA", 1);
    expect(out).toHaveLength(1);
    expect(out[0]?.slug).toBe("environmental-protection-agency");
  });
});