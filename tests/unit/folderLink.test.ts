import { describe, expect, it } from "vitest";
import { driveFolderUrl, parseDriveFolderId } from "../../src/lib/folderLink";

describe("Drive folder links", () => {
  it("reads a folder id from a share link", () => {
    expect(parseDriveFolderId("https://drive.google.com/drive/folders/abcDEF_123-456")).toBe(
      "abcDEF_123-456",
    );
  });

  it("reads a raw folder id", () => {
    expect(parseDriveFolderId("abcDEF_123-456")).toBe("abcDEF_123-456");
  });

  it("rejects unrelated text", () => {
    expect(parseDriveFolderId("not a folder")).toBeNull();
  });

  it("builds a folder URL", () => {
    expect(driveFolderUrl("abcDEF_123-456")).toBe(
      "https://drive.google.com/drive/folders/abcDEF_123-456",
    );
  });
});
