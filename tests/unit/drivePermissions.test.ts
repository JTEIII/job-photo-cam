import { afterEach, describe, expect, it, vi } from "vitest";
import { DriveError } from "../../src/drive/driveApi";
import {
  ACCOUNT_CANNOT_ADD_MESSAGE,
  explainDriveWriteError,
  FOLDER_NOT_FOUND_MESSAGE,
  PARENT_FOLDER_DENIED_MESSAGE,
  STORAGE_QUOTA_MESSAGE,
} from "../../src/drive/errors";
import { startResumableSession } from "../../src/drive/upload";

vi.mock("../../src/drive/googleAuth", () => ({
  getAccessToken: async () => "test-token",
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Drive parent-folder permissions", () => {
  it("maps Drive error reasons to specific messages", () => {
    expect(explainDriveWriteError(403, "appNotAuthorizedToFile")).toBe(PARENT_FOLDER_DENIED_MESSAGE);
    expect(explainDriveWriteError(404, "notFound")).toBe(FOLDER_NOT_FOUND_MESSAGE);
    expect(explainDriveWriteError(403, "insufficientFilePermissions")).toBe(ACCOUNT_CANNOT_ADD_MESSAGE);
    expect(explainDriveWriteError(403, "storageQuotaExceeded")).toBe(STORAGE_QUOTA_MESSAGE);
    expect(explainDriveWriteError(429, "rateLimitExceeded")).toContain("slow down");
    expect(explainDriveWriteError(503)).toContain("temporary problem");
    expect(PARENT_FOLDER_DENIED_MESSAGE).not.toContain("Nothing was uploaded.");
  });

  it("surfaces a clear error when Drive refuses to start an upload into a parent folder", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: 403,
              message: "The user has not granted the app 123 write access to the file phase-1.",
              errors: [{ reason: "appNotAuthorizedToFile" }],
            },
          },
          { status: 403 },
        ),
      ),
    );
    await expect(
      startResumableSession(
        {
          name: "123_example_st_framing_01.jpg",
          mimeType: "image/jpeg",
          parents: ["phase-1"],
          appProperties: { jobPhotoCamId: "file-1" },
        },
        3,
      ),
    ).rejects.toMatchObject({
      message: PARENT_FOLDER_DENIED_MESSAGE,
      status: 403,
      reason: "appNotAuthorizedToFile",
    });
  });

  it("surfaces a clear error when the parent folder is not found at upload start", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          {
            error: {
              code: 404,
              message: "File not found: phase-missing.",
              errors: [{ reason: "notFound" }],
            },
          },
          { status: 404 },
        ),
      ),
    );
    await expect(
      startResumableSession(
        {
          name: "clip.mp4",
          mimeType: "video/mp4",
          parents: ["phase-missing"],
          appProperties: { jobPhotoCamId: "file-2" },
        },
        8,
      ),
    ).rejects.toBeInstanceOf(DriveError);
    await expect(
      startResumableSession(
        {
          name: "clip.mp4",
          mimeType: "video/mp4",
          parents: ["phase-missing"],
          appProperties: { jobPhotoCamId: "file-2" },
        },
        8,
      ),
    ).rejects.toMatchObject({ message: FOLDER_NOT_FOUND_MESSAGE, status: 404 });
  });
});
