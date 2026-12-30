import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveBatchWithFiles, listFilesForBatch } from "../../src/lib/idb";
import type { QueueBatch, QueueFile } from "../../src/types";

vi.mock("../../src/drive/driveApi", async () => {
  const actual = await vi.importActual<typeof import("../../src/drive/driveApi")>("../../src/drive/driveApi");
  return {
    ...actual,
    listFileNames: vi.fn(async () => ["123_example_st_framing_01.jpg"]),
    findFileByClientId: vi.fn(async (id: string) =>
      id === "already-there" ? { id: "drive-existing", name: "x.jpg", mimeType: "image/jpeg" } : null,
    ),
    findFileByClientIdWithBackoff: vi.fn(async (id: string) =>
      id === "already-there" ? { id: "drive-existing", name: "x.jpg", mimeType: "image/jpeg" } : null,
    ),
    getDriveItem: vi.fn(async (id: string) => ({ id, name: "saved.jpg", mimeType: "image/jpeg" })),
  };
});

vi.mock("../../src/drive/upload", () => ({
  uploadBlobResumable: vi.fn(async () => ({ id: "drive-new", webViewLink: "https://drive.google.com/file/d/drive-new" })),
}));

import { DriveError, findFileByClientIdWithBackoff } from "../../src/drive/driveApi";
import { PARENT_FOLDER_DENIED_MESSAGE } from "../../src/drive/errors";
import { uploadBlobResumable } from "../../src/drive/upload";
import { processQueue, runQueuePass } from "../../src/queue/uploader";

function batch(): QueueBatch {
  return {
    id: "batch-1",
    createdAt: 1,
    note: "North wall",
    jobId: "job-1",
    jobName: "123 Example St",
    folderId: "phase-1",
    folderName: "Framing",
    folderPath: "Photos/10 Framing",
    jobSlug: "123_example_st",
    phaseSlug: "framing",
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

describe("upload queue", () => {
  beforeEach(async () => {
    indexedDB.deleteDatabase("job-photo-cam");
    vi.mocked(uploadBlobResumable).mockClear();
    vi.mocked(findFileByClientIdWithBackoff).mockClear();
    vi.mocked(uploadBlobResumable).mockImplementation(async () => ({
      id: "drive-new",
      webViewLink: "https://drive.google.com/file/d/drive-new",
    }));
    vi.mocked(findFileByClientIdWithBackoff).mockImplementation(async (id: string) =>
      id === "already-there" ? { id: "drive-existing", name: "x.jpg", mimeType: "image/jpeg" } : null,
    );
  });

  it("names files after the highest existing number and stores the note as description", async () => {
    await saveBatchWithFiles(batch(), [file("file-1")]);
    await processQueue();
    const stored = await listFilesForBatch("batch-1");
    expect(stored[0]?.assignedName).toBe("123_example_st_framing_02.jpg");
    expect(stored[0]?.status).toBe("done");
    expect(uploadBlobResumable).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({
          description: "North wall",
          appProperties: { jobPhotoCamId: "file-1" },
        }),
      }),
    );
  });

  it("does not upload again when Drive already has the client id", async () => {
    await saveBatchWithFiles(batch(), [file("already-there")]);
    await processQueue();
    expect(uploadBlobResumable).not.toHaveBeenCalled();
    const stored = await listFilesForBatch("batch-1");
    expect(stored[0]?.status).toBe("done");
    expect(stored[0]?.driveFileId).toBe("drive-existing");
  });

  it("fails the file with a clear message when Drive refuses the parent folder", async () => {
    vi.mocked(uploadBlobResumable).mockRejectedValue(
      new DriveError(PARENT_FOLDER_DENIED_MESSAGE, 403, "appNotAuthorizedToFile"),
    );
    await saveBatchWithFiles(batch(), [file("file-denied")]);
    await processQueue();
    const stored = await listFilesForBatch("batch-1");
    expect(stored[0]?.status).toBe("failed");
    expect(stored[0]?.error).toBe(PARENT_FOLDER_DENIED_MESSAGE);
  });

  it("lets two upload loops on one queue create exactly one Drive file", async () => {
    vi.mocked(findFileByClientIdWithBackoff).mockResolvedValue(null);
    let created = 0;
    vi.mocked(uploadBlobResumable).mockImplementation(async () => {
      created += 1;
      await new Promise((resolve) => setTimeout(resolve, 40));
      return { id: `drive-${created}`, webViewLink: `https://drive.google.com/file/d/drive-${created}` };
    });
    await saveBatchWithFiles(batch(), [file("file-race")]);
    await Promise.all([runQueuePass(), runQueuePass()]);
    expect(created).toBe(1);
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
    const stored = await listFilesForBatch("batch-1");
    expect(stored[0]?.status).toBe("done");
    expect(stored[0]?.driveFileId).toBe("drive-1");
  });
});
