import { FOLDER_MIME } from "../config";
import { sleep } from "../lib/time";
import { getAccessToken } from "./googleAuth";
import { parseDriveErrorResponse } from "./errors";
import type { DriveItem } from "../types";

const DRIVE = "https://www.googleapis.com/drive/v3";

export class DriveError extends Error {
  status: number;
  reason?: string;
  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(url, { ...init, headers });
  if (response.status === 401) {
    throw new DriveError("Google sign-in expired. Tap Sign in again.", 401);
  }
  return response;
}

async function readError(response: Response): Promise<{ message: string; reason?: string }> {
  return parseDriveErrorResponse(response);
}

export async function getDriveItem(id: string): Promise<DriveItem> {
  const params = new URLSearchParams({
    fields: "id,name,mimeType,webViewLink,trashed",
    supportsAllDrives: "true",
  });
  const response = await driveFetch(`${DRIVE}/files/${encodeURIComponent(id)}?${params}`);
  if (!response.ok) {
    const parsed = await readError(response);
    throw new DriveError(parsed.message, response.status, parsed.reason);
  }
  return (await response.json()) as DriveItem;
}

export async function listChildren(folderId: string): Promise<DriveItem[]> {
  const items: DriveItem[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType, webViewLink)",
      pageSize: "1000",
      orderBy: "name_natural",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      corpora: "allDrives",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await driveFetch(`${DRIVE}/files?${params}`);
    if (!response.ok) {
      const parsed = await readError(response);
      throw new DriveError(parsed.message, response.status, parsed.reason);
    }
    const json = (await response.json()) as { files?: DriveItem[]; nextPageToken?: string };
    items.push(...(json.files ?? []));
    pageToken = json.nextPageToken ?? "";
  } while (pageToken);
  return items;
}

export async function listFolders(folderId: string): Promise<DriveItem[]> {
  const children = await listChildren(folderId);
  return children.filter((item) => item.mimeType === FOLDER_MIME);
}

export async function listFileNames(folderId: string): Promise<string[]> {
  const children = await listChildren(folderId);
  return children.filter((item) => item.mimeType !== FOLDER_MIME).map((item) => item.name);
}

export async function findFileByClientId(clientId: string): Promise<DriveItem | null> {
  const safe = clientId.replace(/'/g, "\\'");
  const params = new URLSearchParams({
    q: `appProperties has { key='jobPhotoCamId' and value='${safe}' } and trashed = false`,
    fields: "files(id, name, mimeType, webViewLink)",
    pageSize: "5",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
    corpora: "allDrives",
  });
  const response = await driveFetch(`${DRIVE}/files?${params}`);
  if (!response.ok) {
    const parsed = await readError(response);
    throw new DriveError(parsed.message, response.status, parsed.reason);
  }
  const json = (await response.json()) as { files?: DriveItem[] };
  return json.files?.[0] ?? null;
}

export async function findFileByClientIdWithBackoff(
  clientId: string,
  delaysMs: number[] = [0, 250, 500, 1000],
): Promise<DriveItem | null> {
  for (const delay of delaysMs) {
    if (delay > 0) {
      await sleep(delay);
    }
    const found = await findFileByClientId(clientId);
    if (found) return found;
  }
  return null;
}

export async function findPhotosFolder(jobFolderId: string): Promise<DriveItem | null> {
  const folders = await listFolders(jobFolderId);
  return folders.find((folder) => folder.name.toLowerCase() === "photos") ?? null;
}
