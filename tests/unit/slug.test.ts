import { describe, expect, it } from "vitest";
import { jobSlug, phaseSlug, slugify } from "../../src/lib/slug";

describe("slugify", () => {
  it("turns a street address into a file-safe slug", () => {
    expect(jobSlug("123 Example St")).toBe("123_example_st");
  });

  it("strips leading phase numbers and joins nested folders", () => {
    expect(phaseSlug("Photos/10 Framing/Drywall")).toBe("framing_drywall");
  });

  it("uses photos when the pick is the Photos folder itself", () => {
    expect(phaseSlug("Photos")).toBe("photos");
  });

  it("collapses punctuation", () => {
    expect(slugify("A & B")).toBe("a_b");
  });
});
