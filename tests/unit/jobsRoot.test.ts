import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getConfiguredJobsRootId, isJobsRootLocked } from "../../src/config";
import { hideJob, getHiddenJobIds, unhideJob } from "../../src/lib/idb";
import {
  hiddenYearJobs,
  isYearFolderName,
  sortYearFoldersNewestFirst,
  visibleRecents,
  visibleYearGroups,
} from "../../src/lib/jobs";
import type { DriveItem, JobYearGroup, RecentPick } from "../../src/types";

vi.mock("../../src/drive/googleAuth", () => ({
  getAccessToken: async () => "test-token",
}));

const FOLDER = "application/vnd.google-apps.folder";

function folder(id: string, name: string, modifiedTime?: string): DriveItem {
  return { id, name, mimeType: FOLDER, modifiedTime };
}

describe("Jobs root lock", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("locks the parent folder when VITE_JOBS_ROOT_ID is set", () => {
    vi.stubEnv("VITE_JOBS_ROOT_ID", "jobs-root");
    expect(getConfiguredJobsRootId()).toBe("jobs-root");
    expect(isJobsRootLocked()).toBe(true);
  });

  it("keeps the fallback picker when VITE_JOBS_ROOT_ID is unset", () => {
    vi.stubEnv("VITE_JOBS_ROOT_ID", "");
    expect(getConfiguredJobsRootId()).toBe("");
    expect(isJobsRootLocked()).toBe(false);
  });
});

describe("year folders and job filters", () => {
  it("matches only year folders named like 2026 Properties", () => {
    expect(isYearFolderName("2026 Properties")).toBe(true);
    expect(isYearFolderName("2025 Properties")).toBe(true);
    expect(isYearFolderName("2026 properties")).toBe(false);
    expect(isYearFolderName("Archive")).toBe(false);
    expect(isYearFolderName("123 Example St")).toBe(false);
  });

  it("sorts year folders newest first", () => {
    const years = sortYearFoldersNewestFirst([
      folder("year-2025", "2025 Properties"),
      folder("year-2027", "2027 Properties"),
      folder("year-2026", "2026 Properties"),
    ]);
    expect(years.map((year) => year.name)).toEqual(["2027 Properties", "2026 Properties", "2025 Properties"]);
  });

  it("hides finished jobs from the year groups and recents", () => {
    const groups: JobYearGroup[] = [
      {
        year: folder("year-2026", "2026 Properties"),
        jobs: [folder("job-1", "123 Example St"), folder("job-older", "45 Sample Rd")],
      },
    ];
    expect(visibleYearGroups(groups, ["job-1"])[0]?.jobs.map((job) => job.id)).toEqual(["job-older"]);
    expect(hiddenYearJobs(groups, ["job-1"]).map((job) => job.id)).toEqual(["job-1"]);
    const recents: RecentPick[] = [
      {
        jobId: "job-1",
        jobName: "123 Example St",
        folderId: "phase-drywall",
        folderName: "Drywall",
        folderPath: "Photos/10 Framing/Drywall",
        photosFolderId: "photos-1",
        usedAt: 1,
      },
    ];
    expect(visibleRecents(recents, ["job-1"])).toEqual([]);
  });
});

describe("hidden jobs on this phone", () => {
  beforeEach(() => {
    indexedDB.deleteDatabase("job-photo-cam");
  });

  it("stores hide and unhide without changing Drive", async () => {
    await expect(hideJob("job-1")).resolves.toEqual(["job-1"]);
    await expect(getHiddenJobIds()).resolves.toEqual(["job-1"]);
    await expect(unhideJob("job-1")).resolves.toEqual([]);
    await expect(getHiddenJobIds()).resolves.toEqual([]);
  });
});

describe("listing jobs by year", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists year folders under the parent and keeps only jobs with Photos, newest first", async () => {
    const children: Record<string, DriveItem[]> = {
      "jobs-root": [
        folder("year-2025", "2025 Properties"),
        folder("year-2026", "2026 Properties"),
        folder("archive", "Archive"),
      ],
      "year-2026": [
        folder("job-older", "45 Sample Rd", "2026-06-01T12:00:00.000Z"),
        folder("job-1", "123 Example St", "2026-12-20T12:00:00.000Z"),
        folder("job-nophotos", "Office Notes", "2026-12-21T12:00:00.000Z"),
      ],
      "year-2025": [folder("job-prior", "88 Sample Ave", "2025-11-01T12:00:00.000Z")],
      "job-1": [folder("photos-1", "Photos")],
      "job-older": [folder("photos-older", "Photos")],
      "job-nophotos": [],
      "job-prior": [folder("photos-prior", "Photos")],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo) => {
        const url = new URL(String(input));
        const parent = (url.searchParams.get("q") || "").match(/'([^']+)' in parents/)?.[1] ?? "";
        return Response.json({ files: children[parent] ?? [] });
      }),
    );

    const { listJobsByYear } = await import("../../src/drive/driveApi");
    const groups = await listJobsByYear("jobs-root");
    expect(groups.map((group) => group.year.name)).toEqual(["2026 Properties", "2025 Properties"]);
    expect(groups[0]?.jobs.map((job) => job.name)).toEqual(["123 Example St", "45 Sample Rd"]);
    expect(groups[1]?.jobs.map((job) => job.name)).toEqual(["88 Sample Ave"]);
  });
});
