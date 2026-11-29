import { describe, expect, it } from "vitest";
import { validateIsoDate } from "../src/federal-register/urls";
import { DOCUMENT_NUMBER_RE } from "../src/constants";

describe("input validation", () => {
  it("rejects malformed publication dates", () => {
    expect(() => validateIsoDate("published_from", "11/30/2026")).toThrow(
      /YYYY-MM-DD/,
    );
  });

  it("accepts valid document numbers", () => {
    expect(DOCUMENT_NUMBER_RE.test("2026-24346")).toBe(true);
    expect(DOCUMENT_NUMBER_RE.test("bad")).toBe(false);
  });
});