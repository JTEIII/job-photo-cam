import { releaseQueueLock, renewQueueLock, tryAcquireQueueLock } from "../lib/idb";
import { newId } from "../lib/ids";

const LOCK_NAME = "jpc-queue";
const LEASE_MS = 30_000;
const WAIT_MS = 40;
const MAX_WAIT_MS = 10 * 60_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withIndexedDbLock<T>(fn: () => Promise<T>): Promise<T> {
  const owner = newId();
  const started = Date.now();
  while (Date.now() - started < MAX_WAIT_MS) {
    const acquired = await tryAcquireQueueLock(owner, LEASE_MS);
    if (acquired) {
      const beat = setInterval(() => {
        void renewQueueLock(owner, LEASE_MS);
      }, 5_000);
      try {
        return await fn();
      } finally {
        clearInterval(beat);
        await releaseQueueLock(owner);
      }
    }
    await sleep(WAIT_MS);
  }
  throw new Error("Could not lock the upload queue");
}

export async function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (locks?.request) {
    return locks.request(LOCK_NAME, { mode: "exclusive" }, () => fn());
  }
  return withIndexedDbLock(fn);
}

export const QUEUE_CLAIM_LEASE_MS = 60_000;
