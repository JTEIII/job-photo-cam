import { beforeEach, describe, expect, it } from "vitest";
import {
  getJobsRoot,
  getRecents,
  listFilesForBatch,
  rememberRecent,
  saveBatchWithFiles,
  setJobsRoot,
} from "../../src/lib/idb";
import type { QueueBatch, QueueFile } from "../../src/types";

describe("local storage", () => {
  beforeEach(async () => {
    indexedDB.deleteDatabase("job-photo-cam");
  });

  it("remembers the Jobs folder", async () => {
    await setJobsRoot({ id: "folder-jobs", name: "Jobs" });
    await expect(getJobsRoot()).resolves.toEqual({ id: "folder-jobs", name: "Jobs" });
  });

  it("keeps recent job and phase picks", async () => {
    await rememberRecent({
      jobId: "job-1",
      jobName: "123 Example St",
      folderId: "phase-1",
      folderName: "Drywall",
      folderPath: "Photos/10 Framing/Drywall",
      photosFolderId: "photos-1",
      usedAt: 1,
    });
    const recents = await getRecents();
    expect(recents).toHaveLength(1);
    expect(recents[0]?.jobName).toBe("123 Example St");
  });

  it("persists a queued batch and its files", async () => {
    const batch: QueueBatch = {
      id: "batch-1",
      createdAt: 1,
      note: "Check the north wall",
      jobId: "job-1",
      jobName: "123 Example St",
      folderId: "phase-1",
      folderName: "Drywall",
      folderPath: "Photos/10 Framing/Drywall",
      jobSlug: "123_example_st",
      phaseSlug: "framing_drywall",
      status: "queued",
    };
    const file: QueueFile = {
      id: "file-1",
      batchId: "batch-1",
      kind: "photo",
      mimeType: "image/jpeg",
      blob: new Blob(["abc"], { type: "image/jpeg" }),
      status: "queued",
      progress: 0,
    };
    await saveBatchWithFiles(batch, [file]);
    const stored = await listFilesForBatch("batch-1");
    expect(stored).toHaveLength(1);
    expect(stored[0]?.id).toBe("file-1");
  });
});
