import { isFolderInsideRoot } from "../drive/driveApi";
import { getRecents, updateRecents } from "./idb";
import type { DriveItem, JobYearGroup, RecentPick } from "../types";

export const YEAR_FOLDER_RE = /^\d{4} Properties$/;

export function isYearFolderName(name: string): boolean {
  return YEAR_FOLDER_RE.test(name);
}

export function yearNumber(name: string): number {
  return Number(name.slice(0, 4));
}

export function sortYearFoldersNewestFirst(years: DriveItem[]): DriveItem[] {
  return [...years].sort((left, right) => yearNumber(right.name) - yearNumber(left.name));
}

export function visibleJobs(jobs: DriveItem[], hiddenIds: string[], showHidden: boolean): DriveItem[] {
  if (showHidden) return jobs;
  const hidden = new Set(hiddenIds);
  return jobs.filter((job) => !hidden.has(job.id));
}

export function hiddenJobs(jobs: DriveItem[], hiddenIds: string[]): DriveItem[] {
  const hidden = new Set(hiddenIds);
  return jobs.filter((job) => hidden.has(job.id));
}

export function visibleYearGroups(groups: JobYearGroup[], hiddenIds: string[]): JobYearGroup[] {
  return groups.map((group) => ({
    year: group.year,
    jobs: visibleJobs(group.jobs, hiddenIds, false),
  }));
}

export function hiddenYearJobs(groups: JobYearGroup[], hiddenIds: string[]): DriveItem[] {
  return groups.flatMap((group) => hiddenJobs(group.jobs, hiddenIds));
}

export function visibleRecents(recents: RecentPick[], hiddenIds: string[]): RecentPick[] {
  const hidden = new Set(hiddenIds);
  return recents.filter((recent) => !hidden.has(recent.jobId));
}

export async function filterRecentsInsideRoot(recents: RecentPick[], rootId: string): Promise<RecentPick[]> {
  if (!rootId) return recents;
  const kept: RecentPick[] = [];
  for (const recent of recents) {
    try {
      if (await isFolderInsideRoot(recent.folderId, rootId)) kept.push(recent);
    } catch {
      kept.push(recent);
    }
  }
  return kept;
}

export async function pruneRecentsOutsideRoot(rootId: string): Promise<{
  recents: RecentPick[];
  unverifiedFolderIds: string[];
}> {
  if (!rootId) return { recents: await getRecents(), unverifiedFolderIds: [] };
  const snapshot = await getRecents();
  const dropped = new Set<string>();
  const unverifiedFolderIds: string[] = [];
  const memo = new Map<string, boolean>();
  for (const recent of snapshot) {
    try {
      if (!(await isFolderInsideRoot(recent.folderId, rootId, memo))) dropped.add(recent.folderId);
    } catch {
      unverifiedFolderIds.push(recent.folderId);
    }
  }
  if (dropped.size === 0) return { recents: await getRecents(), unverifiedFolderIds };
  const recents = await updateRecents((latest) => latest.filter((item) => !dropped.has(item.folderId)));
  return { recents, unverifiedFolderIds };
}
