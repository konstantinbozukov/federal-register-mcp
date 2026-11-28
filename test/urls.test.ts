import { describe, expect, it } from "vitest";
import { buildDocumentsSearchUrl } from "../src/federal-register/urls";

describe("buildDocumentsSearchUrl", () => {
  it("includes term, types, agencies, and date filters", () => {
    const url = buildDocumentsSearchUrl({
      term: "PFAS",
      types: ["RULE", "NOTICE"],
      agencies: ["environmental-protection-agency"],
      publishedFrom: "2026-10-01",
      publishedTo: "2026-11-30",
      order: "newest",
      limit: 5,
      page: 2,
    });

    const parsed = new URL(url);
    const sp = parsed.searchParams;
    expect(sp.get("conditions[term]")).toBe("PFAS");
    expect(sp.getAll("conditions[type][]")).toEqual(["RULE", "NOTICE"]);
    expect(sp.getAll("conditions[agencies][]")).toEqual([
      "environmental-protection-agency",
    ]);
    expect(sp.get("conditions[publication_date][gte]")).toBe("2026-10-01");
    expect(sp.get("conditions[publication_date][lte]")).toBe("2026-11-30");
    expect(sp.get("order")).toBe("newest");
    expect(sp.get("per_page")).toBe("5");
    expect(sp.get("page")).toBe("2");
    expect(sp.getAll("fields[]")).toContain("document_number");
    expect(sp.getAll("fields[]")).toContain("abstract");
  });
});