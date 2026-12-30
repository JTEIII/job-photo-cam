import type { JobsRoot, QueueBatch, QueueFile, RecentPick } from "../types";

const DB_NAME = "job-photo-cam";
const DB_VERSION = 1;

type KvRow = { key: string; value: unknown };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv", { keyPath: "key" });
      if (!db.objectStoreNames.contains("batches")) db.createObjectStore("batches", { keyPath: "id" });
      if (!db.objectStoreNames.contains("files")) {
        const files = db.createObjectStore("files", { keyPath: "id" });
        files.createIndex("batchId", "batchId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open local storage"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Storage write failed"));
    tx.onabort = () => reject(tx.error ?? new Error("Storage write aborted"));
  });
}

async function withStore<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const objectStore = tx.objectStore(store);
      const req = fn(objectStore);
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error ?? new Error("Storage operation failed"));
      if (req) {
        req.onerror = () => reject(req.error ?? new Error("Storage request failed"));
      }
    });
  } finally {
    db.close();
  }
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const row = await withStore<KvRow>("kv", "readonly", (store) => store.get(key));
  return row?.value as T | undefined;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await withStore("kv", "readwrite", (store) => store.put({ key, value }));
}

export async function kvDelete(key: string): Promise<void> {
  await withStore("kv", "readwrite", (store) => store.delete(key));
}

export async function getJobsRoot(): Promise<JobsRoot | undefined> {
  return kvGet<JobsRoot>("jobsRoot");
}

export async function setJobsRoot(root: JobsRoot): Promise<void> {
  await kvSet("jobsRoot", root);
}

export async function getHiddenJobIds(): Promise<string[]> {
  return (await kvGet<string[]>("hiddenJobs")) ?? [];
}

export async function hideJob(jobId: string): Promise<string[]> {
  const current = await getHiddenJobIds();
  if (current.includes(jobId)) return current;
  const next = [...current, jobId];
  await kvSet("hiddenJobs", next);
  return next;
}

export async function unhideJob(jobId: string): Promise<string[]> {
  const next = (await getHiddenJobIds()).filter((id) => id !== jobId);
  await kvSet("hiddenJobs", next);
  return next;
}

export async function getRecents(): Promise<RecentPick[]> {
  return (await kvGet<RecentPick[]>("recents")) ?? [];
}

export async function rememberRecent(pick: RecentPick): Promise<void> {
  const current = await getRecents();
  const next = [pick, ...current.filter((item) => item.folderId !== pick.folderId)].slice(0, 8);
  await kvSet("recents", next);
}

export async function saveRecents(recents: RecentPick[]): Promise<void> {
  await kvSet("recents", recents);
}

export async function updateRecents(mutator: (current: RecentPick[]) => RecentPick[]): Promise<RecentPick[]> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const req = store.get("recents");
      let next: RecentPick[] = [];
      req.onsuccess = () => {
        const row = req.result as KvRow | undefined;
        const current = (row?.value as RecentPick[] | undefined) ?? [];
        next = mutator(current);
        store.put({ key: "recents", value: next });
      };
      tx.oncomplete = () => resolve(next);
      tx.onerror = () => reject(tx.error ?? new Error("Could not update recent picks"));
      req.onerror = () => reject(req.error ?? new Error("Could not read recent picks"));
    });
  } finally {
    db.close();
  }
}

export async function saveBatch(batch: QueueBatch): Promise<void> {
  await withStore("batches", "readwrite", (store) => store.put(batch));
}

export async function getBatch(id: string): Promise<QueueBatch | undefined> {
  return withStore<QueueBatch>("batches", "readonly", (store) => store.get(id));
}

export async function listBatches(): Promise<QueueBatch[]> {
  const rows = (await withStore<QueueBatch[]>("batches", "readonly", (store) => store.getAll())) ?? [];
  return rows.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveFile(file: QueueFile): Promise<void> {
  await withStore("files", "readwrite", (store) => store.put(file));
}

type QueueLockRecord = { owner: string; expiresAt: number };

export async function tryAcquireQueueLock(owner: string, leaseMs: number): Promise<boolean> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const req = store.get("queueLock");
      let acquired = false;
      req.onsuccess = () => {
        const row = req.result as KvRow | undefined;
        const current = row?.value as QueueLockRecord | undefined;
        const now = Date.now();
        if (current && current.owner !== owner && current.expiresAt > now) {
          acquired = false;
          return;
        }
        store.put({ key: "queueLock", value: { owner, expiresAt: now + leaseMs } });
        acquired = true;
      };
      tx.oncomplete = () => resolve(acquired);
      tx.onerror = () => reject(tx.error ?? new Error("Could not lock the upload queue"));
      req.onerror = () => reject(req.error ?? new Error("Could not read the upload lock"));
    });
  } finally {
    db.close();
  }
}

export async function renewQueueLock(owner: string, leaseMs: number): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const req = store.get("queueLock");
      req.onsuccess = () => {
        const row = req.result as KvRow | undefined;
        const current = row?.value as QueueLockRecord | undefined;
        if (current?.owner === owner) {
          store.put({ key: "queueLock", value: { owner, expiresAt: Date.now() + leaseMs } });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not renew the upload lock"));
    });
  } finally {
    db.close();
  }
}

export async function releaseQueueLock(owner: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const req = store.get("queueLock");
      req.onsuccess = () => {
        const row = req.result as KvRow | undefined;
        const current = row?.value as QueueLockRecord | undefined;
        if (current?.owner === owner) store.delete("queueLock");
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Could not release the upload lock"));
    });
  } finally {
    db.close();
  }
}

export async function claimFileForUpload(id: string, owner: string, leaseMs: number): Promise<QueueFile | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      const store = tx.objectStore("files");
      const req = store.get(id);
      let claimed: QueueFile | null = null;
      req.onsuccess = () => {
        const file = req.result as QueueFile | undefined;
        if (!file) {
          claimed = null;
          return;
        }
        if (file.status === "done") {
          claimed = file;
          return;
        }
        const now = Date.now();
        const active = file.status === "uploading" || file.status === "verifying";
        const heldByOther =
          active &&
          Boolean(file.claimOwner) &&
          file.claimOwner !== owner &&
          (file.claimExpiresAt ?? 0) > now;
        if (heldByOther) {
          claimed = null;
          return;
        }
        const verifying = Boolean(file.finalChunkSent) && !file.driveFileId;
        claimed = {
          ...file,
          status: verifying ? "verifying" : "uploading",
          error: undefined,
          claimOwner: owner,
          claimExpiresAt: now + leaseMs,
        };
        store.put(claimed);
      };
      tx.oncomplete = () => resolve(claimed);
      tx.onerror = () => reject(tx.error ?? new Error("Could not claim queued file"));
      tx.onabort = () => reject(tx.error ?? new Error("Claim aborted"));
      req.onerror = () => reject(req.error ?? new Error("Could not read queued file"));
    });
  } finally {
    db.close();
  }
}

export async function renewFileClaim(id: string, owner: string, leaseMs: number): Promise<boolean> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      const store = tx.objectStore("files");
      const req = store.get(id);
      let renewed = false;
      req.onsuccess = () => {
        const file = req.result as QueueFile | undefined;
        if (!file || file.claimOwner !== owner || file.status === "done") return;
        store.put({ ...file, claimExpiresAt: Date.now() + leaseMs });
        renewed = true;
      };
      tx.oncomplete = () => resolve(renewed);
      tx.onerror = () => reject(tx.error ?? new Error("Could not renew file claim"));
    });
  } finally {
    db.close();
  }
}

function releasedStatus(file: QueueFile): QueueFile["status"] {
  if (file.finalChunkSent && !file.driveFileId) return "verifying";
  if (file.status === "uploading" || file.status === "verifying") return "queued";
  return file.status;
}

export async function reclaimExpiredClaims(): Promise<number> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      const store = tx.objectStore("files");
      const req = store.getAll();
      let changed = 0;
      req.onsuccess = () => {
        const now = Date.now();
        for (const file of req.result as QueueFile[]) {
          if (file.status !== "uploading" && file.status !== "verifying") continue;
          const expired = !file.claimOwner || (file.claimExpiresAt ?? 0) <= now;
          if (!expired) continue;
          store.put({
            ...file,
            status: releasedStatus(file),
            claimOwner: undefined,
            claimExpiresAt: undefined,
          });
          changed += 1;
        }
      };
      tx.oncomplete = () => resolve(changed);
      tx.onerror = () => reject(tx.error ?? new Error("Could not reclaim expired uploads"));
      req.onerror = () => reject(req.error ?? new Error("Could not read queued files"));
    });
  } finally {
    db.close();
  }
}

export async function releaseClaimsOwnedBy(owner: string): Promise<number> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      const store = tx.objectStore("files");
      const req = store.getAll();
      let changed = 0;
      req.onsuccess = () => {
        for (const file of req.result as QueueFile[]) {
          if (file.claimOwner !== owner) continue;
          if (file.status === "done") continue;
          store.put({
            ...file,
            status: releasedStatus(file),
            claimOwner: undefined,
            claimExpiresAt: undefined,
          });
          changed += 1;
        }
      };
      tx.oncomplete = () => resolve(changed);
      tx.onerror = () => reject(tx.error ?? new Error("Could not release upload claims"));
      req.onerror = () => reject(req.error ?? new Error("Could not read queued files"));
    });
  } finally {
    db.close();
  }
}

export async function getFile(id: string): Promise<QueueFile | undefined> {
  return withStore<QueueFile>("files", "readonly", (store) => store.get(id));
}

export async function listFiles(): Promise<QueueFile[]> {
  return (await withStore<QueueFile[]>("files", "readonly", (store) => store.getAll())) ?? [];
}

export async function listFilesForBatch(batchId: string): Promise<QueueFile[]> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("files", "readonly");
      const index = tx.objectStore("files").index("batchId");
      const req = index.getAll(batchId);
      req.onsuccess = () => resolve(req.result as QueueFile[]);
      req.onerror = () => reject(req.error ?? new Error("Could not read queued files"));
    });
  } finally {
    db.close();
  }
}

export async function saveBatchWithFiles(batch: QueueBatch, files: QueueFile[]): Promise<void> {
  const db = await openDb();
  try {
    const tx = db.transaction(["batches", "files"], "readwrite");
    tx.objectStore("batches").put(batch);
    for (const file of files) tx.objectStore("files").put(file);
    await txDone(tx);
  } finally {
    db.close();
  }
}

export async function clearDoneBatches(): Promise<void> {
  const batches = await listBatches();
  const files = await listFiles();
  const db = await openDb();
  try {
    const tx = db.transaction(["batches", "files"], "readwrite");
    for (const batch of batches) {
      if (batch.status !== "done") continue;
      tx.objectStore("batches").delete(batch.id);
      for (const file of files.filter((item) => item.batchId === batch.id)) {
        tx.objectStore("files").delete(file.id);
      }
    }
    await txDone(tx);
  } finally {
    db.close();
  }
}
