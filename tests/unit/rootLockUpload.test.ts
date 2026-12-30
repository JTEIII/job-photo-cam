import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { saveBatchWithFiles, listFilesForBatch } from "../../src/lib/idb";
import type { QueueBatch, QueueFile } from "../../src/types";

vi.mock("../../src/drive/driveApi", async () => {
  const actual = await vi.importActual<typeof import("../../src/drive/driveApi")>("../../src/drive/driveApi");
  return {
    ...actual,
    listFileNames: vi.fn(async (folderId: string) => {
      await fetch(`https://www.googleapis.com/drive/v3/files?q='${folderId}' in parents`);
      return [];
    }),
    findFileByClientId: vi.fn(async () => null),
    findFileByClientIdWithBackoff: vi.fn(async () => null),
    getDriveItem: vi.fn(async (id: string) => ({ id, name: "saved.jpg", mimeType: "image/jpeg" })),
    isFolderInsideRoot: vi.fn(async (folderId: string) => folderId === "phase-1"),
  };
});

vi.mock("../../src/drive/upload", () => ({
  uploadBlobResumable: vi.fn(async () => ({ id: "drive-new", webViewLink: "https://drive.google.com/file/d/drive-new" })),
}));

import { isFolderInsideRoot, listFileNames } from "../../src/drive/driveApi";
import { OUTSIDE_JOBS_ROOT_MESSAGE } from "../../src/drive/errors";
import { uploadBlobResumable } from "../../src/drive/upload";
import { processQueue } from "../../src/queue/uploader";

function batch(folderId: string): QueueBatch {
  return {
    id: "batch-1",
    createdAt: 1,
    note: "",
    jobId: folderId === "phase-1" ? "job-1" : "personal",
    jobName: folderId === "phase-1" ? "123 Example St" : "Personal",
    folderId,
    folderName: folderId === "phase-1" ? "Framing" : "Notes",
    folderPath: folderId === "phase-1" ? "Photos/10 Framing" : "Notes",
    jobSlug: folderId === "phase-1" ? "123_example_st" : "personal",
    phaseSlug: folderId === "phase-1" ? "framing" : "notes",
    status: "queued",
  };
}

function file(id: string): QueueFile {
  return {
    id,
    batchId: "batch-1",
    kind: "photo",
    mimeType: "image/jpeg",
    blob: new Blob(["pic"], { type: "image/jpeg" }),
    status: "queued",
    progress: 0,
  };
}

describe("queued uploads and the Jobs parent lock", () => {
  beforeEach(async () => {
    indexedDB.deleteDatabase("job-photo-cam");
    vi.stubEnv("VITE_JOBS_ROOT_ID", "jobs-root");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ files: [] })));
    vi.mocked(uploadBlobResumable).mockClear();
    vi.mocked(listFileNames).mockClear();
    vi.mocked(isFolderInsideRoot).mockClear();
    vi.mocked(isFolderInsideRoot).mockImplementation(async (folderId: string) => folderId === "phase-1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("holds an outside-root queued upload as Failed and never uploads it", async () => {
    await saveBatchWithFiles(batch("personal-phase"), [file("file-outside")]);
    await processQueue();
    const stored = await listFilesForBatch("batch-1");
    expect(stored[0]?.status).toBe("failed");
    expect(stored[0]?.error).toBe(OUTSIDE_JOBS_ROOT_MESSAGE);
    expect(stored[0]?.permanentFailure).toBe(true);
    expect(uploadBlobResumable).not.toHaveBeenCalled();
    expect(listFileNames).not.toHaveBeenCalled();
    expect(
      vi.mocked(fetch).mock.calls.filter((call) => String(call[0]).includes("/drive/v3/files?")),
    ).toHaveLength(0);
  });

  it("still uploads a queued shot whose folder is inside the Jobs parent", async () => {
    await saveBatchWithFiles(batch("phase-1"), [file("file-inside")]);
    await processQueue();
    const stored = await listFilesForBatch("batch-1");
    expect(stored[0]?.status).toBe("done");
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
  });
});
