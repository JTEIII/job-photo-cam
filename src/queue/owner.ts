import { newId } from "../lib/ids";

const CLAIM_OWNER_KEY = "jpc.claimOwner";

export function getTabClaimOwner(): string {
  try {
    const existing = sessionStorage.getItem(CLAIM_OWNER_KEY);
    if (existing) return existing;
    const id = newId();
    sessionStorage.setItem(CLAIM_OWNER_KEY, id);
    return id;
  } catch {
    return newId();
  }
}
