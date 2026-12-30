import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findPhotosFolder, listFolders } from "../../src/drive/driveApi";

vi.mock("../../src/drive/googleAuth", () => ({
  getAccessToken: async () => "test-token",
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Drive listing", () => {
  it("lists only folders", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          files: [
            { id: "job-1", name: "123 Example St", mimeType: "application/vnd.google-apps.folder" },
            { id: "file-1", name: "notes.txt", mimeType: "text/plain" },
          ],
        }),
      ),
    );
    const folders = await listFolders("jobs-root");
    expect(folders.map((folder) => folder.name)).toEqual(["123 Example St"]);
  });

  it("finds the Photos folder case-insensitively", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          files: [{ id: "photos-1", name: "Photos", mimeType: "application/vnd.google-apps.folder" }],
        }),
      ),
    );
    await expect(findPhotosFolder("job-1")).resolves.toMatchObject({ id: "photos-1" });
  });

  it("never includes Drive delete, move, or rename calls", () => {
    const source = readFileSync(resolve("src/drive/driveApi.ts"), "utf8") + readFileSync(resolve("src/drive/upload.ts"), "utf8");
    expect(source).not.toMatch(/method:\s*["']DELETE["']/);
    expect(source).not.toMatch(/method:\s*["']PATCH["']/);
    expect(source).not.toMatch(/addParents|removeParents/);
  });
});
