import { describe, expect, it } from "vitest";
import { assignNames, fileNameFor, highestIndex, nextIndex } from "../../src/lib/naming";

describe("file naming", () => {
  it("builds the expected name", () => {
    expect(fileNameFor("123_example_st", "framing_drywall", 1, "jpg")).toBe(
      "123_example_st_framing_drywall_01.jpg",
    );
  });

  it("continues after the highest existing number", () => {
    const existing = [
      "123_example_st_framing_drywall_01.jpg",
      "123_example_st_framing_drywall_07.jpg",
      "other_file.jpg",
    ];
    expect(highestIndex(existing, "123_example_st", "framing_drywall")).toBe(7);
    expect(nextIndex(existing, "123_example_st", "framing_drywall")).toBe(8);
  });

  it("assigns unique names for a batch without overwriting", () => {
    const names = assignNames(
      ["123_example_st_framing_01.jpg"],
      "123_example_st",
      "framing",
      [
        { mimeType: "image/jpeg", kind: "photo" },
        { mimeType: "video/mp4", kind: "video" },
      ],
    );
    expect(names).toEqual(["123_example_st_framing_02.jpg", "123_example_st_framing_03.mp4"]);
  });
});
