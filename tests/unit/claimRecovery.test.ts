import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claimFileForUpload, getFile, saveBatchWithFiles, saveFile } from "../../src/lib/idb";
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

import { uploadBlobResumable } from "../../src/drive/upload";
import { getTabClaimOwner } from "../../src/queue/owner";
import { processQueue, startQueueListeners } from "../../src/queue/uploader";
import { reclaimExpiredClaims, releaseClaimsOwnedBy } from "../../src/lib/idb";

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

describe("claim recovery", () => {
  let stop: (() => void) | undefined;

  beforeEach(async () => {
    indexedDB.deleteDatabase("job-photo-cam");
    sessionStorage.clear();
    vi.mocked(uploadBlobResumable).mockReset();
    vi.mocked(uploadBlobResumable).mockImplementation(async () => ({
      id: "drive-new",
      webViewLink: "https://drive.google.com/file/d/drive-new",
    }));
  });

  afterEach(() => {
    stop?.();
    stop = undefined;
  });

  it("reclaims an expired claim and uploads exactly once with no user action", async () => {
    await saveBatchWithFiles(batch, [file("file-dead")]);
    await claimFileForUpload("file-dead", "dead-owner", 60_000);
    const claimed = await getFile("file-dead");
    await saveFile({ ...claimed!, claimExpiresAt: Date.now() - 1 });

    stop = startQueueListeners();
    await vi.waitFor(async () => {
      const stored = await getFile("file-dead");
      expect(stored?.status).toBe("done");
    });
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
    expect((await getFile("file-dead"))?.driveFileId).toBe("drive-new");
  });

  it("lets a reloaded tab resume its own sessionStorage claim", async () => {
    const owner = getTabClaimOwner();
    await saveBatchWithFiles(batch, [file("file-reload")]);
    await claimFileForUpload("file-reload", owner, 60_000);
    expect(getTabClaimOwner()).toBe(owner);
    await processQueue();
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
    expect((await getFile("file-reload"))?.status).toBe("done");
  });

  it("takes over when a lease expires mid-upload", async () => {
    let releaseFirst: (() => void) | undefined;
    let started = 0;
    vi.mocked(uploadBlobResumable).mockImplementation(async (options) => {
      started += 1;
      if (started === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        await options.onProgress?.({ sent: 1, total: 1 });
      }
      return { id: `drive-${started}`, webViewLink: `https://drive.google.com/file/d/drive-${started}` };
    });

    await saveBatchWithFiles(batch, [file("file-lease")]);
    const first = processQueue();
    await vi.waitFor(() => expect(started).toBe(1));
    const claimed = await getFile("file-lease");
    await saveFile({ ...claimed!, claimOwner: "other-tab", claimExpiresAt: Date.now() - 1 });
    await reclaimExpiredClaims();
    const second = processQueue();
    releaseFirst?.();
    await Promise.all([first, second]);
    const stored = await getFile("file-lease");
    expect(stored?.status).toBe("done");
    expect(stored?.driveFileId).toBe("drive-2");
    expect(started).toBe(2);
  });

  it("releases this tab's claim on close and uploads once afterwards", async () => {
    let releaseFirst: (() => void) | undefined;
    let started = 0;
    vi.mocked(uploadBlobResumable).mockImplementation(async (options) => {
      started += 1;
      if (started === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
        await options.onProgress?.({ sent: 1, total: 1 });
      }
      return { id: `drive-${started}`, webViewLink: `https://drive.google.com/file/d/drive-${started}` };
    });

    await saveBatchWithFiles(batch, [file("file-close")]);
    const first = processQueue();
    await vi.waitFor(() => expect(started).toBe(1));
    await releaseClaimsOwnedBy(getTabClaimOwner());
    expect((await getFile("file-close"))?.status).toBe("queued");
    releaseFirst?.();
    await first;
    expect((await getFile("file-close"))?.status).toBe("queued");
    await processQueue();
    expect((await getFile("file-close"))?.status).toBe("done");
    expect(started).toBe(2);
  });
});
