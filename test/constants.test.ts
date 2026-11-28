import { describe, expect, it } from "vitest";
import { DISCLAIMER_NOTES, READ_ONLY_ANNOTATIONS } from "../src/constants";

describe("constants", () => {
  it("documents unofficial disclaimer and read-only hints", () => {
    expect(DISCLAIMER_NOTES).toMatch(/govinfo\.gov/);
    expect(READ_ONLY_ANNOTATIONS.readOnlyHint).toBe(true);
    expect(READ_ONLY_ANNOTATIONS.destructiveHint).toBe(false);
  });
});