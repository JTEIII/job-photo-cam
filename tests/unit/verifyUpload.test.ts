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
  uploadBlobResumable: vi.fn(async () => ({ id: "drive-dup", webViewLink: "https://drive.google.com/file/d/drive-dup" })),
}));

import { findFileByClientId } from "../../src/drive/driveApi";
import { uploadBlobResumable } from "../../src/drive/upload";
import { processQueue } from "../../src/queue/uploader";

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
  status: "uploading",
};

describe("verify finished uploads", () => {
  beforeEach(() => {
    indexedDB.deleteDatabase("job-photo-cam");
    sessionStorage.clear();
    vi.mocked(uploadBlobResumable).mockClear();
    vi.mocked(findFileByClientId).mockReset();
  });

  afterEach(() => {
    setTimeForTests();
  });

  it("finds the existing Drive file after a 60s search lag and does not upload again", async () => {
    const started = 1_700_000_000_000;
    let clock = started;
    setTimeForTests({
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    });
    vi.mocked(findFileByClientId).mockImplementation(async () => {
      if (clock < started + 60_000) return null;
      return { id: "drive-lagged", name: "shot.jpg", mimeType: "image/jpeg", webViewLink: "https://drive.google.com/file/d/drive-lagged" };
    });

    const queued: QueueFile = {
      id: "file-lag",
      batchId: "batch-1",
      kind: "photo",
      mimeType: "image/jpeg",
      blob: new Blob(["pic"], { type: "image/jpeg" }),
      status: "uploading",
      progress: 99,
      assignedName: "123_example_st_framing_01.jpg",
      finalChunkSent: true,
      verifyUntil: started + 5 * 60_000,
    };
    await saveBatchWithFiles(batch, [queued]);
    await processQueue();
    const stored = await getFile("file-lag");
    expect(uploadBlobResumable).not.toHaveBeenCalled();
    expect(stored?.status).toBe("done");
    expect(stored?.driveFileId).toBe("drive-lagged");
    expect(clock).toBeGreaterThanOrEqual(started + 60_000);
  });

  it("marks a possible duplicate if Checking Drive expires and the shot is uploaded again", async () => {
    const started = 1_700_000_000_000;
    setTimeForTests({
      now: () => started,
      sleep: async () => undefined,
    });
    vi.mocked(findFileByClientId).mockResolvedValue(null);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const queued: QueueFile = {
      id: "file-miss",
      batchId: "batch-1",
      kind: "photo",
      mimeType: "image/jpeg",
      blob: new Blob(["pic"], { type: "image/jpeg" }),
      status: "verifying",
      progress: 99,
      assignedName: "123_example_st_framing_01.jpg",
      finalChunkSent: true,
      verifyUntil: started - 1,
    };
    await saveBatchWithFiles(batch, [queued]);
    await processQueue();
    const stored = await getFile("file-miss");
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
    expect(stored?.status).toBe("done");
    expect(stored?.possibleDuplicate).toBe(true);
    expect(warn).toHaveBeenCalledWith("Possible duplicate, check Drive", "file-miss");
    warn.mockRestore();
  });
});
