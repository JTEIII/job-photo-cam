import { describe, expect, it } from "vitest";
import { APP_VERSION, DRIVE_SCOPES } from "../../src/config";

describe("Drive scopes", () => {
  it("asks for file create plus metadata listing, not full Drive access", () => {
    expect(DRIVE_SCOPES).toContain("drive.file");
    expect(DRIVE_SCOPES).toContain("drive.metadata.readonly");
    expect(DRIVE_SCOPES).not.toContain("auth/drive ");
    expect(DRIVE_SCOPES.split(" ")).not.toContain("https://www.googleapis.com/auth/drive");
  });

  it("ships as 0.1.4", () => {
    expect(APP_VERSION).toBe("0.1.4");
  });
});
