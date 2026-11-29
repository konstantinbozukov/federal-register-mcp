import { describe, expect, it } from "vitest";

const live = process.env.LIVE === "1";

describe.skipIf(!live)("live Federal Register API", () => {
  it("hits documents.json?per_page=1", async () => {
    const response = await fetch(
      "https://www.federalregister.gov/api/v1/documents.json?per_page=1&fields[]=document_number",
      {
        headers: {
          "User-Agent":
            "federal-register-mcp (+https://github.com/konstantinbozukov/federal-register-mcp)",
        },
      },
    );
    expect(response.ok).toBe(true);
    const body = (await response.json()) as { results: unknown[] };
    expect(body.results.length).toBe(1);
  });
});