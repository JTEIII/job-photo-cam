import { spawnSync } from "node:child_process";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DriveItem, RecentPick } from "../../src/types";

vi.mock("../../src/drive/googleAuth", () => ({
  getAccessToken: async () => "test-token",
}));

const FOLDER = "application/vnd.google-apps.folder";

const TREE: Record<string, DriveItem> = {
  root: { id: "root", name: "My Drive", mimeType: FOLDER },
  "jobs-root": { id: "jobs-root", name: "Jobs", mimeType: FOLDER, parents: ["root"] },
  "year-2026": { id: "year-2026", name: "2026 Properties", mimeType: FOLDER, parents: ["jobs-root"] },
  "job-1": { id: "job-1", name: "123 Example St", mimeType: FOLDER, parents: ["year-2026"] },
  "photos-1": { id: "photos-1", name: "Photos", mimeType: FOLDER, parents: ["job-1"] },
  "phase-1": { id: "phase-1", name: "Framing", mimeType: FOLDER, parents: ["photos-1"] },
  personal: { id: "personal", name: "Personal", mimeType: FOLDER, parents: ["root"] },
  "personal-phase": { id: "personal-phase", name: "Notes", mimeType: FOLDER, parents: ["personal"] },
};

function stubDriveTree() {
  TREE["jobs-root"] = { id: "jobs-root", name: "Jobs", mimeType: FOLDER, parents: ["root"] };
  TREE["phase-1"] = { id: "phase-1", name: "Framing", mimeType: FOLDER, parents: ["photos-1"] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo) => {
      const url = new URL(String(input));
      const match = url.pathname.match(/\/drive\/v3\/files\/([^/]+)$/);
      if (!match) return Response.json({ files: [] });
      const item = TREE[decodeURIComponent(match[1] ?? "")];
      if (!item) {
        return Response.json({ error: { message: "Not found", errors: [{ reason: "notFound" }] } }, { status: 404 });
      }
      return Response.json(item);
    }),
  );
}

function recent(folderId: string, jobId: string, jobName: string): RecentPick {
  return {
    jobId,
    jobName,
    folderId,
    folderName: folderId,
    folderPath: folderId,
    photosFolderId: "photos-1",
    usedAt: 1,
  };
}

describe("Drive query escaping", () => {
  it("escapes backslashes before quotes", async () => {
    const { escapeDriveQueryValue } = await import("../../src/drive/driveApi");
    expect(escapeDriveQueryValue("a\\b'c")).toBe("a\\\\b\\'c");
  });
});

describe("folder parent walk", () => {
  beforeEach(() => {
    TREE["phase-1"] = { id: "phase-1", name: "Framing", mimeType: FOLDER, parents: ["photos-1"] };
    stubDriveTree();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("treats a nested phase folder as inside the Jobs parent", async () => {
    const { isFolderInsideRoot } = await import("../../src/drive/driveApi");
    await expect(isFolderInsideRoot("phase-1", "jobs-root")).resolves.toBe(true);
  });

  it("treats a folder outside the Jobs parent as outside", async () => {
    const { isFolderInsideRoot } = await import("../../src/drive/driveApi");
    await expect(isFolderInsideRoot("personal-phase", "jobs-root")).resolves.toBe(false);
  });

  it("re-reads parents after a folder moves outside the Jobs parent", async () => {
    const { isFolderInsideRoot } = await import("../../src/drive/driveApi");
    await expect(isFolderInsideRoot("phase-1", "jobs-root")).resolves.toBe(true);
    TREE["phase-1"] = { ...TREE["phase-1"]!, parents: ["personal"] };
    await expect(isFolderInsideRoot("phase-1", "jobs-root")).resolves.toBe(false);
  });

  it("uses cache no-store on parent-walk fetches", async () => {
    const { isFolderInsideRoot } = await import("../../src/drive/driveApi");
    await isFolderInsideRoot("phase-1", "jobs-root");
    expect(vi.mocked(fetch).mock.calls[0]?.[1]).toEqual(expect.objectContaining({ cache: "no-store" }));
  });

  it("fails closed when the configured Jobs parent itself is trashed", async () => {
    const { isFolderInsideRoot } = await import("../../src/drive/driveApi");
    TREE["jobs-root"] = { ...TREE["jobs-root"]!, trashed: true };
    await expect(isFolderInsideRoot("phase-1", "jobs-root")).resolves.toBe(false);
    const rootFetches = vi.mocked(fetch).mock.calls.filter((call) => String(call[0]).includes("/files/jobs-root"));
    expect(rootFetches.length).toBeGreaterThan(0);
  });

  it("treats a trashed folder or a non-folder as outside the Jobs parent", async () => {
    const { isFolderInsideRoot } = await import("../../src/drive/driveApi");
    TREE["phase-1"] = { ...TREE["phase-1"]!, trashed: true };
    await expect(isFolderInsideRoot("phase-1", "jobs-root")).resolves.toBe(false);
    TREE["phase-1"] = { id: "phase-1", name: "notes.txt", mimeType: "text/plain", parents: ["photos-1"] };
    await expect(isFolderInsideRoot("phase-1", "jobs-root")).resolves.toBe(false);
  });

  it("treats a parent walk deeper than 20 as outside the Jobs parent", async () => {
    const { isFolderInsideRoot } = await import("../../src/drive/driveApi");
    let parent = "jobs-root";
    for (let index = 1; index <= 21; index += 1) {
      const id = `deep-${index}`;
      TREE[id] = { id, name: id, mimeType: FOLDER, parents: [parent] };
      parent = id;
    }
    await expect(isFolderInsideRoot("deep-21", "jobs-root")).resolves.toBe(false);
  });

  it("rethrows a rate-limit or server error instead of calling the folder outside the root", async () => {
    const { DriveError, isFolderInsideRoot } = await import("../../src/drive/driveApi");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: { message: "Rate limit", errors: [{ reason: "rateLimitExceeded" }] } }, { status: 429 }),
      ),
    );
    await expect(isFolderInsideRoot("phase-1", "jobs-root")).rejects.toMatchObject({ status: 429 });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: { message: "backend error" } }, { status: 503 })),
    );
    await expect(isFolderInsideRoot("phase-1", "jobs-root")).rejects.toBeInstanceOf(DriveError);
  });
});

describe("Recent picks inside the Jobs parent", () => {
  beforeEach(() => {
    stubDriveTree();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shares parent reads across Recents for one startup walk only", async () => {
    const { isFolderInsideRoot } = await import("../../src/drive/driveApi");
    const { pruneRecentsOutsideRoot } = await import("../../src/lib/jobs");
    const { rememberRecent } = await import("../../src/lib/idb");
    indexedDB.deleteDatabase("job-photo-cam");
    await rememberRecent(recent("phase-1", "job-1", "123 Example St"));
    await rememberRecent(recent("photos-1", "job-1", "123 Example St"));
    await pruneRecentsOutsideRoot("jobs-root");
    const startupCalls = vi.mocked(fetch).mock.calls.length;
    vi.mocked(fetch).mockClear();
    await isFolderInsideRoot("phase-1", "jobs-root");
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(0);
    expect(startupCalls).toBeLessThanOrEqual(6);
  });

  it("keeps in-root Recents and drops the rest", async () => {
    const { filterRecentsInsideRoot } = await import("../../src/lib/jobs");
    const recents = [
      recent("phase-1", "job-1", "123 Example St"),
      recent("personal-phase", "personal", "Personal"),
    ];
    await expect(filterRecentsInsideRoot(recents, "jobs-root")).resolves.toEqual([recents[0]]);
  });

  it("leaves Recents alone when no Jobs parent is set", async () => {
    const { filterRecentsInsideRoot } = await import("../../src/lib/jobs");
    const recents = [recent("personal-phase", "personal", "Personal")];
    await expect(filterRecentsInsideRoot(recents, "")).resolves.toEqual(recents);
  });

  it("keeps a Recent when the parent check fails and merges with a Recent saved during the check", async () => {
    indexedDB.deleteDatabase("job-photo-cam");
    const { rememberRecent, getRecents } = await import("../../src/lib/idb");
    const { pruneRecentsOutsideRoot } = await import("../../src/lib/jobs");
    await rememberRecent(recent("phase-1", "job-1", "123 Example St"));
    await rememberRecent(recent("personal-phase", "personal", "Personal"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/phase-1")) {
          await rememberRecent(recent("phase-closing", "job-1", "123 Example St"));
          return Response.json({ error: { message: "backend error" } }, { status: 503 });
        }
        const match = url.pathname.match(/\/drive\/v3\/files\/([^/]+)$/);
        const item = TREE[decodeURIComponent(match?.[1] ?? "")];
        if (!item) {
          return Response.json({ error: { message: "Not found", errors: [{ reason: "notFound" }] } }, { status: 404 });
        }
        return Response.json(item);
      }),
    );
    const pruned = await pruneRecentsOutsideRoot("jobs-root");
    expect(pruned.unverifiedFolderIds).toEqual(["phase-1"]);
    expect(pruned.recents.map((item) => item.folderId).sort()).toEqual(["phase-1", "phase-closing"]);
    await expect(getRecents()).resolves.toEqual(pruned.recents);
  });
});

describe("release build env check", () => {
  it("fails with a clear error when the Client ID or Jobs parent ID is missing", () => {
    const result = spawnSync(process.execPath, ["scripts/check-release-env.mjs"], {
      encoding: "utf8",
      env: { ...process.env, VITE_GOOGLE_CLIENT_ID: "", VITE_JOBS_ROOT_ID: "" },
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Release build needs VITE_GOOGLE_CLIENT_ID and VITE_JOBS_ROOT_ID");
  });

  it("passes when both release values are set", () => {
    const result = spawnSync(process.execPath, ["scripts/check-release-env.mjs"], {
      encoding: "utf8",
      env: {
        ...process.env,
        VITE_GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
        VITE_JOBS_ROOT_ID: "jobs-root",
      },
    });
    expect(result.status).toBe(0);
  });
});
