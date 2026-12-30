import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listFilesForBatch, saveBatchWithFiles } from "../../src/lib/idb";
import type { DriveItem, QueueBatch, QueueFile } from "../../src/types";

vi.mock("../../src/drive/googleAuth", () => ({
  getAccessToken: async () => "test-token",
}));

vi.mock("../../src/drive/upload", () => ({
  uploadBlobResumable: vi.fn(async () => ({ id: "drive-new", webViewLink: "https://drive.google.com/file/d/drive-new" })),
}));

import { DriveError } from "../../src/drive/driveApi";
import { OUTSIDE_JOBS_ROOT_MESSAGE } from "../../src/drive/errors";
import { uploadBlobResumable } from "../../src/drive/upload";
import { processQueue, retryFile } from "../../src/queue/uploader";

const FOLDER = "application/vnd.google-apps.folder";

const TREE: Record<string, DriveItem> = {
  root: { id: "root", name: "My Drive", mimeType: FOLDER },
  "jobs-root": { id: "jobs-root", name: "Jobs", mimeType: FOLDER, parents: ["root"] },
  "year-2026": { id: "year-2026", name: "2026 Properties", mimeType: FOLDER, parents: ["jobs-root"] },
  "job-1": { id: "job-1", name: "123 Example St", mimeType: FOLDER, parents: ["year-2026"] },
  "photos-1": { id: "photos-1", name: "Photos", mimeType: FOLDER, parents: ["job-1"] },
  "phase-1": { id: "phase-1", name: "Framing", mimeType: FOLDER, parents: ["photos-1"] },
  personal: { id: "personal", name: "Personal", mimeType: FOLDER, parents: ["root"] },
};

function stubDriveTree() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo) => {
      const url = new URL(String(input));
      const match = url.pathname.match(/\/drive\/v3\/files\/([^/]+)$/);
      if (match) {
        const item = TREE[decodeURIComponent(match[1] ?? "")];
        if (!item) {
          return Response.json({ error: { message: "Not found", errors: [{ reason: "notFound" }] } }, { status: 404 });
        }
        return Response.json(item);
      }
      return Response.json({ files: [] });
    }),
  );
}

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

describe("retry after a queued folder moves outside the Jobs parent", () => {
  beforeEach(() => {
    indexedDB.deleteDatabase("job-photo-cam");
    vi.stubEnv("VITE_JOBS_ROOT_ID", "jobs-root");
    TREE["phase-1"] = { id: "phase-1", name: "Framing", mimeType: FOLDER, parents: ["photos-1"] };
    stubDriveTree();
    vi.mocked(uploadBlobResumable).mockReset();
    vi.mocked(uploadBlobResumable).mockRejectedValue(new DriveError("backend error", 500));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("rechecks Drive parents on Retry and never uploads after the folder moves out", async () => {
    await saveBatchWithFiles(batch, [file("file-moved")]);
    await processQueue();
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
    expect((await listFilesForBatch("batch-1"))[0]?.status).toBe("failed");

    TREE["phase-1"] = { id: "phase-1", name: "Framing", mimeType: FOLDER, parents: ["personal"] };
    vi.mocked(uploadBlobResumable).mockResolvedValue({
      id: "drive-outside",
      webViewLink: "https://drive.google.com/file/d/drive-outside",
    });

    await retryFile("file-moved");
    const stored = await listFilesForBatch("batch-1");
    expect(stored[0]?.status).toBe("failed");
    expect(stored[0]?.error).toBe(OUTSIDE_JOBS_ROOT_MESSAGE);
    expect(uploadBlobResumable).toHaveBeenCalledTimes(1);
  });
});
