import { describe, expect, it } from "vitest";
import {
  buildAgenciesUrl,
  buildDocumentUrl,
  buildPublicInspectionUrl,
} from "../src/federal-register/urls";
import { trimPublicInspection } from "../src/federal-register/trim";
import { FederalRegisterClient } from "../src/federal-register/client";
import { createMockFederalRegisterFetch } from "./helpers";
import { formatResultsTable } from "../scripts/preflight-lib.mjs";

describe("URL builders", () => {
  it("builds document and agencies URLs", () => {
    expect(buildDocumentUrl("2026-1")).toContain("/documents/2026-1.json");
    expect(buildAgenciesUrl()).toContain("/agencies.json");
    expect(buildPublicInspectionUrl()).toContain("public-inspection-documents");
  });
});

describe("public inspection trimming", () => {
  it("maps pdf and agency fields", () => {
    const row = trimPublicInspection({
      document_number: "2026-x",
      title: "Title",
      agency_names: ["EPA"],
      public_inspection_pdf_url: "https://example/pdf",
    });
    expect(row.pdf_url).toBe("https://example/pdf");
    expect(row.agency_names).toEqual(["EPA"]);
  });
});

describe("list_public_inspection_documents", () => {
  it("respects limit after fetch", async () => {
    const client = new FederalRegisterClient({
      fetchFn: createMockFederalRegisterFetch(),
    });
    const data = await client.listPublicInspectionDocuments(1);
    expect(data.results).toHaveLength(1);
    expect(data.returned).toBe(1);
  });
});

describe("formatResultsTable", () => {
  it("prints stable columns", () => {
    const table = formatResultsTable([
      { id: "mcp.initialize", level: "pass", message: "ok" },
    ]);
    expect(table).toContain("mcp.initialize");
    expect(table).toContain("pass");
  });
});