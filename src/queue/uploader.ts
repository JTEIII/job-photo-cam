import { getConfiguredJobsRootId } from "../config";
import {
  DriveError,
  findFileByClientId,
  findFileByClientIdWithBackoff,
  getDriveItem,
  isFolderInsideRoot,
  listFileNames,
} from "../drive/driveApi";
import {
  explainDriveWriteError,
  isParentAccessFailure,
  isPermanentUploadFailure,
  OUTSIDE_JOBS_ROOT_MESSAGE,
  PARENT_FOLDER_DENIED_MESSAGE,
} from "../drive/errors";
import { uploadBlobResumable } from "../drive/upload";
import { assignNames } from "../lib/naming";
import {
  claimFileForUpload,
  getBatch,
  getFile,
  listBatches,
  listFiles,
  listFilesForBatch,
  reclaimExpiredClaims,
  releaseClaimsOwnedBy,
  renewFileClaim,
  saveBatch,
  saveFile,
} from "../lib/idb";
import { now, sleep } from "../lib/time";
import type { DriveItem, QueueBatch, QueueFile } from "../types";
import { QUEUE_CLAIM_LEASE_MS, withQueueLock } from "./lock";
import { getTabClaimOwner } from "./owner";

type Listener = () => void;

const listeners = new Set<Listener>();
const activeUploads = new Set<string>();
let inFlight: Promise<void> | null = null;
let queuedAgain = false;

export const VERIFY_WINDOW_MS = 5 * 60_000;
export const CLAIM_SWEEP_MS = 5_000;
export const RETRY_BACKOFF_START_MS = 5_000;
export const RETRY_BACKOFF_MAX_MS = 5 * 60_000;
export const TRANSIENT_DRIVE_RETRY_LIMIT = 8;
export const POSSIBLE_DUPLICATE_NOTE = "Possible duplicate, check Drive";
const VERIFY_BACKOFF_MS = [0, 1_000, 2_000, 4_000, 8_000, 15_000, 30_000];
const CLAIM_HEARTBEAT_MS = 10_000;

export function onQueueChange(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(): void {
  for (const listener of listeners) listener();
}

function retryDelayMs(attempt: number): number {
  const delay = RETRY_BACKOFF_START_MS * 2 ** Math.max(0, attempt - 1);
  return Math.min(RETRY_BACKOFF_MAX_MS, delay);
}

function shouldAutoRetry(file: QueueFile): boolean {
  if (file.status !== "failed") return true;
  if (file.permanentFailure) return false;
  if ((file.nextRetryAt ?? 0) > now()) return false;
  return true;
}

function isPending(file: QueueFile): boolean {
  if (file.status === "queued" || file.status === "uploading" || file.status === "verifying") return true;
  return file.status === "failed" && shouldAutoRetry(file);
}

function isTransientDriveFailure(status: number, reason?: string): boolean {
  if (status === 429 || status >= 500) return true;
  return reason === "rateLimitExceeded" || reason === "userRateLimitExceeded";
}

async function markFailed(file: QueueFile, message: string, status: number, reason?: string): Promise<void> {
  const retryAttempt = (file.retryAttempt ?? 0) + 1;
  const exhausted = isTransientDriveFailure(status, reason) && retryAttempt >= TRANSIENT_DRIVE_RETRY_LIMIT;
  const permanent = isPermanentUploadFailure(status, reason) || exhausted;
  await saveFile({
    ...file,
    status: "failed",
    error: message,
    errorReason: reason,
    permanentFailure: permanent,
    retryAttempt,
    nextRetryAt: permanent ? undefined : now() + retryDelayMs(retryAttempt),
    claimOwner: undefined,
    claimExpiresAt: undefined,
  });
}

function needsVerify(file: QueueFile): boolean {
  return Boolean(file.finalChunkSent) && !file.driveFileId;
}

async function refreshBatchStatus(batchId: string): Promise<QueueBatch | undefined> {
  const batch = await getBatch(batchId);
  if (!batch) return undefined;
  const files = await listFilesForBatch(batchId);
  if (files.length === 0) {
    batch.status = "done";
    await saveBatch(batch);
    return batch;
  }
  if (files.every((file) => file.status === "done")) batch.status = "done";
  else if (files.some((file) => file.status === "failed") && files.every((file) => file.status === "done" || file.status === "failed")) {
    batch.status = "failed";
  } else if (files.some((file) => file.status === "uploading" || file.status === "verifying")) batch.status = "uploading";
  else batch.status = "queued";
  await saveBatch(batch);
  return batch;
}

async function ensureAssignedNames(batch: QueueBatch, files: QueueFile[]): Promise<QueueFile[]> {
  const unnamed = files.filter((file) => !file.assignedName);
  if (unnamed.length === 0) return files;
  const existing = await listFileNames(batch.folderId);
  const already = files.map((file) => file.assignedName).filter((name): name is string => Boolean(name));
  const names = assignNames([...existing, ...already], batch.jobSlug, batch.phaseSlug, unnamed);
  const updated: QueueFile[] = [];
  let nameIndex = 0;
  for (const file of files) {
    if (file.assignedName) {
      updated.push(file);
      continue;
    }
    const next = { ...file, assignedName: names[nameIndex] };
    nameIndex += 1;
    await saveFile(next);
    updated.push(next);
  }
  return updated;
}

async function markDone(file: QueueFile, driveFileId: string, driveLink?: string, sessionUrl?: string): Promise<void> {
  await saveFile({
    ...file,
    status: "done",
    progress: 100,
    driveFileId,
    driveLink,
    sessionUrl: sessionUrl ?? file.sessionUrl,
    error: undefined,
    claimOwner: undefined,
    claimExpiresAt: undefined,
    finalChunkSent: file.finalChunkSent,
    verifyUntil: undefined,
    nextRetryAt: undefined,
    retryAttempt: undefined,
    permanentFailure: undefined,
    possibleDuplicate: file.possibleDuplicate,
  });
  emit();
}

async function markVerifying(file: QueueFile, owner: string): Promise<QueueFile> {
  const next: QueueFile = {
    ...file,
    status: "verifying",
    error: undefined,
    claimOwner: owner,
    claimExpiresAt: Date.now() + QUEUE_CLAIM_LEASE_MS,
    verifyUntil: file.verifyUntil ?? now() + VERIFY_WINDOW_MS,
  };
  await saveFile(next);
  emit();
  return next;
}

async function searchUntilFound(clientId: string, until: number, stillOwner: () => boolean): Promise<DriveItem | null> {
  let attempt = 0;
  while (stillOwner()) {
    try {
      const found = await findFileByClientId(clientId);
      if (found) return found;
    } catch (error) {
      if (error instanceof DriveError && error.status === 401) throw error;
    }
    if (now() >= until) return null;
    const delay = VERIFY_BACKOFF_MS[Math.min(attempt, VERIFY_BACKOFF_MS.length - 1)] || 250;
    attempt += 1;
    await sleep(Math.min(delay, Math.max(0, until - now())));
  }
  return null;
}

async function recoverExistingUpload(file: QueueFile): Promise<QueueFile | null> {
  if (file.driveFileId) {
    try {
      const item = await getDriveItem(file.driveFileId);
      await markDone(file, item.id, item.webViewLink, file.sessionUrl);
      return null;
    } catch (error) {
      if (!(error instanceof DriveError && (error.status === 404 || error.status === 403))) throw error;
    }
  }
  if (needsVerify(file)) return file;
  const existing = await findFileByClientIdWithBackoff(file.id);
  if (existing) {
    await markDone(file, existing.id, existing.webViewLink, file.sessionUrl);
    return null;
  }
  return file;
}

async function uploadOne(batch: QueueBatch, file: QueueFile, owner: string): Promise<void> {
  if (activeUploads.has(file.id)) return;
  activeUploads.add(file.id);
  let claimed: QueueFile | null = null;
  try {
    claimed = await claimFileForUpload(file.id, owner, QUEUE_CLAIM_LEASE_MS);
  } catch (error) {
    activeUploads.delete(file.id);
    throw error;
  }
  if (!claimed || claimed.status === "done") {
    activeUploads.delete(file.id);
    return;
  }

  let lostClaim = false;
  let current: QueueFile = claimed;
  const heartbeat = setInterval(() => {
    void renewFileClaim(claimed.id, owner, QUEUE_CLAIM_LEASE_MS).then((ok) => {
      if (!ok) lostClaim = true;
    });
  }, CLAIM_HEARTBEAT_MS);

  const persistOwned = async (patch: Partial<QueueFile>): Promise<QueueFile> => {
    const latest = (await getFile(claimed.id)) ?? current;
    if (latest.claimOwner !== owner || latest.status === "done") {
      lostClaim = true;
      throw new Error("Upload claim lost");
    }
    current = { ...latest, ...patch, claimOwner: owner };
    await saveFile(current);
    return current;
  };

  try {
    const remaining = await recoverExistingUpload(claimed);
    if (!remaining) return;

    current = remaining;
    emit();

    if (needsVerify(current)) {
      current = await markVerifying(current, owner);
      const found = await searchUntilFound(current.id, current.verifyUntil ?? now() + VERIFY_WINDOW_MS, () => !lostClaim);
      if (found) {
        await markDone(current, found.id, found.webViewLink, current.sessionUrl);
        return;
      }
      if (lostClaim) return;
      console.warn(POSSIBLE_DUPLICATE_NOTE, current.id);
      current = await persistOwned({
        status: "uploading",
        finalChunkSent: false,
        verifyUntil: undefined,
        sessionUrl: undefined,
        possibleDuplicate: true,
      });
    }

    const rootId = getConfiguredJobsRootId();
    if (rootId && !(await isFolderInsideRoot(batch.folderId, rootId))) {
      await markFailed(current, OUTSIDE_JOBS_ROOT_MESSAGE, 0, "outsideJobsRoot");
      return;
    }

    const result = await uploadBlobResumable({
      blob: current.blob,
      sessionUrl: current.sessionUrl,
      meta: {
        name: current.assignedName || `upload_${current.id}`,
        mimeType: current.mimeType,
        parents: [batch.folderId],
        description: batch.note || undefined,
        appProperties: { jobPhotoCamId: current.id },
      },
      recoverExisting: async () => {
        if (needsVerify(current) || current.finalChunkSent) {
          const found = await searchUntilFound(
            current.id,
            current.verifyUntil ?? now() + VERIFY_WINDOW_MS,
            () => !lostClaim,
          );
          return found ? { id: found.id, webViewLink: found.webViewLink } : null;
        }
        const found = await findFileByClientId(current.id);
        return found ? { id: found.id, webViewLink: found.webViewLink } : null;
      },
      onSession: async (sessionUrl) => {
        await persistOwned({ sessionUrl });
      },
      onBeforeFinalChunk: async () => {
        await persistOwned({
          finalChunkSent: true,
          verifyUntil: current.verifyUntil ?? now() + VERIFY_WINDOW_MS,
        });
      },
      onFileReady: async (uploaded) => {
        await persistOwned({
          driveFileId: uploaded.id,
          driveLink: uploaded.webViewLink,
        });
      },
      onProgress: async ({ sent, total }) => {
        if (lostClaim) throw new Error("Upload claim lost");
        const progress = total === 0 ? 0 : Math.min(99, Math.round((sent / total) * 100));
        await persistOwned({ progress, status: "uploading" });
        const renewed = await renewFileClaim(current.id, owner, QUEUE_CLAIM_LEASE_MS);
        if (!renewed) {
          lostClaim = true;
          throw new Error("Upload claim lost");
        }
        emit();
      },
    });
    if (lostClaim) return;
    await markDone(current, result.id, result.webViewLink, result.sessionUrl);
  } catch (error) {
    const latest = (await getFile(claimed.id)) ?? claimed;
    if (lostClaim || (latest.claimOwner && latest.claimOwner !== owner)) return;
    if (latest.driveFileId) {
      await markDone(latest, latest.driveFileId, latest.driveLink, latest.sessionUrl);
      return;
    }
    if (!latest.claimOwner && (latest.status === "queued" || latest.status === "verifying")) return;
    if (needsVerify(latest)) {
      await saveFile({
        ...latest,
        status: "verifying",
        error: undefined,
        claimOwner: undefined,
        claimExpiresAt: undefined,
      });
      return;
    }
    const message =
      error instanceof DriveError
        ? explainDriveWriteError(error.status, error.reason, error.message)
        : error instanceof Error
          ? error.message
          : "Upload failed";
    await markFailed(
      latest,
      message,
      error instanceof DriveError ? error.status : 0,
      error instanceof DriveError ? error.reason : undefined,
    );
  } finally {
    clearInterval(heartbeat);
    activeUploads.delete(file.id);
  }
  emit();
}

export async function runQueuePass(): Promise<void> {
  const owner = getTabClaimOwner();
  do {
    queuedAgain = false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) break;
    const batches = (await listBatches()).filter((batch) => batch.status !== "done");
    for (const batch of batches) {
      let files = await listFilesForBatch(batch.id);
      if (files.length === 0) {
        await refreshBatchStatus(batch.id);
        continue;
      }
      const pending = files.filter(isPending);
      if (pending.length === 0) {
        await refreshBatchStatus(batch.id);
        continue;
      }
      const rootId = getConfiguredJobsRootId();
      if (rootId) {
        try {
          const inside = await isFolderInsideRoot(batch.folderId, rootId);
          if (!inside) {
            for (const file of pending) {
              await markFailed(file, OUTSIDE_JOBS_ROOT_MESSAGE, 0, "outsideJobsRoot");
            }
            await refreshBatchStatus(batch.id);
            emit();
            continue;
          }
        } catch (error) {
          const message =
            error instanceof DriveError
              ? explainDriveWriteError(error.status, error.reason, error.message)
              : error instanceof Error
                ? error.message
                : "Could not check the Jobs folder";
          for (const file of pending) {
            await markFailed(
              file,
              message,
              error instanceof DriveError ? error.status : 0,
              error instanceof DriveError ? error.reason : undefined,
            );
          }
          await refreshBatchStatus(batch.id);
          emit();
          continue;
        }
      }
      try {
        files = await ensureAssignedNames(batch, files);
      } catch (error) {
        const message =
          error instanceof DriveError && isParentAccessFailure(error.status, error.reason)
            ? PARENT_FOLDER_DENIED_MESSAGE
            : error instanceof DriveError
              ? explainDriveWriteError(error.status, error.reason, error.message)
              : error instanceof Error
                ? error.message
                : "Could not name files";
        for (const file of pending) {
          await markFailed(
            file,
            message,
            error instanceof DriveError ? error.status : 0,
            error instanceof DriveError ? error.reason : undefined,
          );
        }
        await refreshBatchStatus(batch.id);
        emit();
        continue;
      }
      batch.status = "uploading";
      await saveBatch(batch);
      emit();
      for (const file of files) {
        if (file.status === "done") continue;
        if (file.status === "failed" && !shouldAutoRetry(file)) continue;
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          if (needsVerify(file)) {
            await saveFile({ ...file, status: "verifying", claimOwner: undefined, claimExpiresAt: undefined });
          } else {
            await saveFile({ ...file, status: "queued", claimOwner: undefined, claimExpiresAt: undefined });
          }
          break;
        }
        await uploadOne(batch, file, owner);
      }
      await refreshBatchStatus(batch.id);
      emit();
    }
  } while (queuedAgain);
}

export async function processQueue(): Promise<void> {
  if (inFlight) {
    queuedAgain = true;
    await inFlight;
    if (queuedAgain) await processQueue();
    return;
  }
  inFlight = (async () => {
    try {
      do {
        queuedAgain = false;
        await reclaimExpiredClaims();
        await withQueueLock(() => runQueuePass());
      } while (queuedAgain);
    } finally {
      inFlight = null;
    }
  })();
  await inFlight;
}

function queuedForRetry(file: QueueFile): QueueFile {
  return {
    ...file,
    status: "queued",
    error: undefined,
    errorReason: undefined,
    permanentFailure: undefined,
    retryAttempt: 0,
    nextRetryAt: undefined,
    claimOwner: undefined,
    claimExpiresAt: undefined,
  };
}

export async function retryFailed(): Promise<void> {
  const files = await listFiles();
  for (const file of files) {
    if (file.status === "failed") {
      await saveFile(queuedForRetry(file));
    }
  }
  emit();
  await processQueue();
}

export async function retryFile(fileId: string): Promise<void> {
  const files = await listFiles();
  const file = files.find((item) => item.id === fileId);
  if (!file) return;
  await saveFile(queuedForRetry(file));
  emit();
  await processQueue();
}

export async function resetRetryBackoff(): Promise<void> {
  const files = await listFiles();
  for (const file of files) {
    if (file.status !== "failed" || file.permanentFailure) continue;
    await saveFile({ ...file, retryAttempt: 0, nextRetryAt: undefined });
  }
}

async function kickQueue(): Promise<void> {
  await reclaimExpiredClaims();
  emit();
  await processQueue();
}

export function startQueueListeners(): () => void {
  const kick = () => {
    void kickQueue();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") kick();
  };
  const onHide = () => {
    void releaseClaimsOwnedBy(getTabClaimOwner()).then(() => emit());
  };
  const onOnline = () => {
    void resetRetryBackoff().then(kick);
  };
  window.addEventListener("online", onOnline);
  window.addEventListener("pageshow", kick);
  window.addEventListener("pagehide", onHide);
  document.addEventListener("visibilitychange", onVisible);
  const timer = window.setInterval(kick, CLAIM_SWEEP_MS);
  kick();
  return () => {
    window.removeEventListener("online", onOnline);
    window.removeEventListener("pageshow", kick);
    window.removeEventListener("pagehide", onHide);
    document.removeEventListener("visibilitychange", onVisible);
    window.clearInterval(timer);
  };
}
