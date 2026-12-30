import { getAccessToken } from "./googleAuth";
import { DriveError } from "./driveApi";
import { explainDriveWriteError, parseDriveErrorResponse } from "./errors";

export const CHUNK_SIZE = 1024 * 1024; // 1 MiB, multiple of 256 KiB

export type UploadMetadata = {
  name: string;
  mimeType: string;
  parents: string[];
  description?: string;
  appProperties: Record<string, string>;
};

export type UploadProgress = {
  sent: number;
  total: number;
};

export type UploadedFile = {
  id: string;
  webViewLink?: string;
};

async function uploadFetch(url: string, init: RequestInit): Promise<Response> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}

async function throwWriteError(response: Response, fallback: string): Promise<never> {
  const parsed = await parseDriveErrorResponse(response);
  throw new DriveError(
    explainDriveWriteError(response.status, parsed.reason, parsed.message || fallback),
    response.status,
    parsed.reason,
  );
}

export async function startResumableSession(meta: UploadMetadata, size: number): Promise<string> {
  const response = await uploadFetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink,webContentLink",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": meta.mimeType || "application/octet-stream",
        "X-Upload-Content-Length": String(size),
      },
      body: JSON.stringify(meta),
    },
  );
  if (!response.ok) {
    await throwWriteError(response, `Could not start upload (${response.status})`);
  }
  const location = response.headers.get("Location");
  if (!location) throw new Error("Drive did not return an upload session");
  return location;
}

export async function queryUploadStatus(
  sessionUrl: string,
  size: number,
): Promise<{ done: boolean; nextByte: number; file?: UploadedFile }> {
  const response = await uploadFetch(sessionUrl, {
    method: "PUT",
    headers: { "Content-Range": `bytes */${size}` },
  });
  if (response.status === 200 || response.status === 201) {
    const file = (await response.json()) as UploadedFile;
    return { done: true, nextByte: size, file };
  }
  if (response.status === 404) {
    throw new DriveError("Upload session expired", 404);
  }
  if (response.status !== 308) {
    await throwWriteError(response, `Could not check upload (${response.status})`);
  }
  const range = response.headers.get("Range");
  if (!range) return { done: false, nextByte: 0 };
  const end = Number.parseInt(range.split("-")[1] ?? "", 10);
  return { done: false, nextByte: Number.isFinite(end) ? end + 1 : 0 };
}

export async function uploadChunks(
  sessionUrl: string,
  blob: Blob,
  startAt: number,
  onProgress?: (progress: UploadProgress) => void,
  onBeforeFinalChunk?: () => Promise<void> | void,
): Promise<UploadedFile> {
  let start = startAt;
  onProgress?.({ sent: start, total: blob.size });
  while (start < blob.size) {
    const end = Math.min(start + CHUNK_SIZE, blob.size);
    const chunk = blob.slice(start, end);
    if (end === blob.size) await onBeforeFinalChunk?.();
    const response = await uploadFetch(sessionUrl, {
      method: "PUT",
      headers: {
        "Content-Type": blob.type || "application/octet-stream",
        "Content-Range": `bytes ${start}-${end - 1}/${blob.size}`,
      },
      body: chunk,
    });
    if (response.status === 308) {
      const range = response.headers.get("Range");
      if (range) {
        const receivedEnd = Number.parseInt(range.split("-")[1] ?? "", 10);
        start = Number.isFinite(receivedEnd) ? receivedEnd + 1 : end;
      } else {
        start = end;
      }
      onProgress?.({ sent: start, total: blob.size });
      continue;
    }
    if (response.ok) {
      onProgress?.({ sent: blob.size, total: blob.size });
      return (await response.json()) as UploadedFile;
    }
    await throwWriteError(response, `Upload failed (${response.status})`);
  }
  const finished = await queryUploadStatus(sessionUrl, blob.size);
  if (finished.done && finished.file) return finished.file;
  throw new Error("Upload finished without a Drive file id");
}

async function recoverLostSession(
  sessionUrl: string,
  size: number,
  recoverExisting?: () => Promise<UploadedFile | null>,
): Promise<UploadedFile | null> {
  try {
    const again = await queryUploadStatus(sessionUrl, size);
    if (again.done && again.file) return again.file;
  } catch (error) {
    if (!(error instanceof DriveError && error.status === 404)) throw error;
  }
  if (!recoverExisting) return null;
  return recoverExisting();
}

export async function uploadBlobResumable(options: {
  blob: Blob;
  meta: UploadMetadata;
  sessionUrl?: string;
  onProgress?: (progress: UploadProgress) => void;
  onSession?: (sessionUrl: string) => Promise<void> | void;
  onFileReady?: (file: UploadedFile) => Promise<void> | void;
  onBeforeFinalChunk?: () => Promise<void> | void;
  recoverExisting?: () => Promise<UploadedFile | null>;
}): Promise<UploadedFile & { sessionUrl: string }> {
  let sessionUrl = options.sessionUrl;
  let startAt = 0;
  if (sessionUrl) {
    try {
      const status = await queryUploadStatus(sessionUrl, options.blob.size);
      if (status.done && status.file) {
        await options.onFileReady?.(status.file);
        return { ...status.file, sessionUrl };
      }
      startAt = status.nextByte;
    } catch (error) {
      if (error instanceof DriveError && error.status === 404) {
        const recovered = await recoverLostSession(sessionUrl, options.blob.size, options.recoverExisting);
        if (recovered) {
          await options.onFileReady?.(recovered);
          return { ...recovered, sessionUrl };
        }
        sessionUrl = undefined;
      } else {
        throw error;
      }
    }
  }
  if (!sessionUrl) {
    const existing = options.recoverExisting ? await options.recoverExisting() : null;
    if (existing) {
      await options.onFileReady?.(existing);
      return { ...existing, sessionUrl: options.sessionUrl || "" };
    }
    sessionUrl = await startResumableSession(options.meta, options.blob.size);
    await options.onSession?.(sessionUrl);
  }
  const file = await uploadChunks(
    sessionUrl,
    options.blob,
    startAt,
    options.onProgress,
    options.onBeforeFinalChunk,
  );
  await options.onFileReady?.(file);
  return { ...file, sessionUrl };
}
