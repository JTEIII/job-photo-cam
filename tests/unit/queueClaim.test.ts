import { beforeEach, describe, expect, it } from "vitest";
import {
  claimFileForUpload,
  getFile,
  reclaimExpiredClaims,
  saveBatchWithFiles,
  saveFile,
  tryAcquireQueueLock,
} from "../../src/lib/idb";
import type { QueueBatch, QueueFile } from "../../src/types";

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

const file: QueueFile = {
  id: "file-1",
  batchId: "batch-1",
  kind: "photo",
  mimeType: "image/jpeg",
  blob: new Blob(["pic"], { type: "image/jpeg" }),
  status: "queued",
  progress: 0,
};

describe("queue claims and locks", () => {
  beforeEach(() => {
    indexedDB.deleteDatabase("job-photo-cam");
  });

  it("lets only one owner claim a queued file", async () => {
    await saveBatchWithFiles(batch, [file]);
    const [first, second] = await Promise.all([
      claimFileForUpload("file-1", "owner-a", 60_000),
      claimFileForUpload("file-1", "owner-b", 60_000),
    ]);
    const winners = [first, second].filter(Boolean);
    expect(winners).toHaveLength(1);
    expect(winners[0]?.status).toBe("uploading");
  });

  it("returns an expired uploading claim to queued", async () => {
    await saveBatchWithFiles(batch, [file]);
    await claimFileForUpload("file-1", "owner-a", 60_000);
    const claimed = await getFile("file-1");
    await saveFile({ ...claimed!, claimExpiresAt: Date.now() - 1 });
    await expect(reclaimExpiredClaims()).resolves.toBe(1);
    const stored = await getFile("file-1");
    expect(stored?.status).toBe("queued");
    expect(stored?.claimOwner).toBeUndefined();
  });

  it("lets only one owner hold the fallback queue lock", async () => {
    const [first, second] = await Promise.all([
      tryAcquireQueueLock("owner-a", 30_000),
      tryAcquireQueueLock("owner-b", 30_000),
    ]);
    expect([first, second].filter(Boolean)).toHaveLength(1);
  });
});
