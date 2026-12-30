import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getFile, saveBatchWithFiles } from "../../src/lib/idb";
import { setTimeForTests } from "../../src/lib/time";
import type { QueueBatch, QueueFile } from "../../src/types";

vi.mock("../../src/drive/driveApi", async () => {
  const actual = await vi.importActual<typeof import("../../src/drive/driveApi")>("../../src/drive/driveApi");
  return {
    ...actual,
    listFileNames: vi.fn(async () => []),
    findFileByClientId: vi.fn(async () => null),
    findFileByClientIdWithBackoff: vi.fn(async () => null),
    getDriveItem: vi.fn(async (id: string) => ({ id, name: "saved.jpg", mimeType: "image/jpeg" })),
  };
});

vi.mock("../../src/drive/upload", () => ({
  uploadBlobResumable: vi.fn(async () => ({ id: "drive-new", webViewLink: "https://drive.google.com/file/d/drive-new" })),
}));

import { DriveError } from "../../src/drive/driveApi";
import { PARENT_FOLDER_DENIED_MESSAGE, STORAGE_QUOTA_MESSAGE } from "../../src/drive/errors";
import { uploadBlobResumable } from "../../src/drive/upload";
import { TRANSIENT_DRIVE_RETRY_LIMIT, processQueue, resetRetryBackoff, retryFile } from "../../src/queue/uploader";

const batch: QueueBatch = {
  id: "batch-1",
  createdAt: 1,
  note: "",
  jobId: "job-1",
  jobName: "123 Example St",
  folderId: "phase-1",
  folderName: "Framing",
  folderPath: "Photos/10 Framing",
  jobSlug: "123_example_st",
  phaseSlug: "framing",
  status: "queued",
};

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

describe("failed upload retries", () => {
  let clock = 1_700_000_000_000;

  beforeEach(() => {
    indexedDB.deleteDatabase("job-photo-cam");
    sessionStorage.clear();
    clock = 1_700_000_000_000;
    setTimeForTests({ now: () => clock });
    vi.mocked(uploadBlobResumable).mockReset();
  });

  afterEach(() => {
    setTimeForTests();
  });

  it("waits with exponential backoff before auto-retrying a transient failure", async () => {
    vi.mocked(uploadBlobResumable)
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ id: "drive-new", webViewLink: "https://drive.google.com/file/d/drive-new" });
    await saveBatchWithFiles(batch, [file("file-transient")]);
    await processQueue();
    expect((await getFile("file-transient"))?.status).toBe("failed");
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);

    await processQueue();
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);

    clock += 5_000;
    await processQueue();
    expect(uploadBlobResumable).toHaveBeenCalledTimes(2);
    expect((await getFile("file-transient"))?.status).toBe("done");
  });

  it("does not auto-retry permanent Drive errors until Retry is tapped", async () => {
    vi.mocked(uploadBlobResumable).mockRejectedValue(
      new DriveError(PARENT_FOLDER_DENIED_MESSAGE, 403, "appNotAuthorizedToFile"),
    );
    await saveBatchWithFiles(batch, [file("file-denied")]);
    await processQueue();
    clock += 10 * 60_000;
    await processQueue();
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
    expect((await getFile("file-denied"))?.permanentFailure).toBe(true);

    vi.mocked(uploadBlobResumable).mockResolvedValue({
      id: "drive-new",
      webViewLink: "https://drive.google.com/file/d/drive-new",
    });
    await retryFile("file-denied");
    expect((await getFile("file-denied"))?.status).toBe("done");
  });

  it("does not auto-retry a full Drive quota error", async () => {
    vi.mocked(uploadBlobResumable).mockRejectedValue(new DriveError(STORAGE_QUOTA_MESSAGE, 403, "storageQuotaExceeded"));
    await saveBatchWithFiles(batch, [file("file-quota")]);
    await processQueue();
    clock += 10 * 60_000;
    await processQueue();
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
    expect((await getFile("file-quota"))?.error).toBe(STORAGE_QUOTA_MESSAGE);
  });

  it("stops auto-retrying rate-limit and server errors after eight tries", async () => {
    vi.mocked(uploadBlobResumable).mockRejectedValue(new DriveError("slow down", 429, "rateLimitExceeded"));
    await saveBatchWithFiles(batch, [file("file-rate")]);
    for (let attempt = 0; attempt < TRANSIENT_DRIVE_RETRY_LIMIT; attempt += 1) {
      clock += 10 * 60_000;
      await processQueue();
    }
    expect(uploadBlobResumable).toHaveBeenCalledTimes(TRANSIENT_DRIVE_RETRY_LIMIT);
    expect((await getFile("file-rate"))?.permanentFailure).toBe(true);
    clock += 10 * 60_000;
    await processQueue();
    expect(uploadBlobResumable).toHaveBeenCalledTimes(TRANSIENT_DRIVE_RETRY_LIMIT);

    vi.mocked(uploadBlobResumable).mockResolvedValue({
      id: "drive-new",
      webViewLink: "https://drive.google.com/file/d/drive-new",
    });
    await retryFile("file-rate");
    expect((await getFile("file-rate"))?.status).toBe("done");
  });

  it("resets transient backoff when the phone comes back online", async () => {
    vi.mocked(uploadBlobResumable)
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ id: "drive-new", webViewLink: "https://drive.google.com/file/d/drive-new" });
    await saveBatchWithFiles(batch, [file("file-online")]);
    await processQueue();
    await resetRetryBackoff();
    await processQueue();
    expect((await getFile("file-online"))?.status).toBe("done");
  });
});
