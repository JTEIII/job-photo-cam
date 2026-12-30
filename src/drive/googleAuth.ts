import { DRIVE_SCOPES, getGoogleClientId } from "../config";

const TOKEN_KEY = "jpc.token";

type TokenRecord = {
  accessToken: string;
  expiresAt: number;
};

type TokenClient = {
  requestAccessToken: (override?: { prompt?: string }) => void;
};

type GisOauth2 = {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }) => TokenClient;
  revoke: (token: string, done?: () => void) => void;
  hasGrantedAllScopes?: (response: TokenResponse, ...scopes: string[]) => boolean;
};

type TokenResponse = {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
  scope?: string;
};

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GisOauth2;
      };
    };
  }
}

let client: TokenClient | null = null;
let pending: {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
} | null = null;
let gisLoader: Promise<void> | null = null;

function readStoredToken(): TokenRecord | null {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TokenRecord;
    if (!parsed.accessToken || parsed.expiresAt < Date.now() + 30_000) return null;
    return parsed;
  } catch {
    return null;
  }
}

function storeToken(accessToken: string, expiresIn: number): void {
  const record: TokenRecord = {
    accessToken,
    expiresAt: Date.now() + Math.max(60, expiresIn) * 1000,
  };
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(record));
}

export function getCachedToken(): string | null {
  return readStoredToken()?.accessToken ?? null;
}

export function clearCachedToken(): void {
  sessionStorage.removeItem(TOKEN_KEY);
}

export function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisLoader) return gisLoader;
  gisLoader = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-gis]");
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Could not load Google sign-in")));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.dataset.gis = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Google sign-in"));
    document.head.appendChild(script);
  });
  return gisLoader;
}

async function ensureClient(): Promise<TokenClient> {
  const clientId = getGoogleClientId();
  if (!clientId) throw new Error("Google Client ID is missing");
  await loadGis();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) throw new Error("Google sign-in is unavailable");
  if (!client) {
    client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPES,
      callback: (response) => {
        const waiter = pending;
        pending = null;
        if (!waiter) return;
        if (response.error || !response.access_token) {
          waiter.reject(new Error(response.error_description || response.error || "Google sign-in failed"));
          return;
        }
        storeToken(response.access_token, response.expires_in ?? 3600);
        waiter.resolve(response.access_token);
      },
      error_callback: (error) => {
        const waiter = pending;
        pending = null;
        waiter?.reject(new Error(error.message || "Google sign-in was cancelled"));
      },
    });
  }
  return client;
}

export async function requestAccessToken(prompt: "" | "consent" = "consent"): Promise<string> {
  const cached = getCachedToken();
  if (cached && prompt !== "consent") return cached;
  const tokenClient = await ensureClient();
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    tokenClient.requestAccessToken({ prompt });
  });
}

export async function getAccessToken(): Promise<string> {
  const cached = getCachedToken();
  if (cached) return cached;
  return requestAccessToken("");
}

export async function signOut(): Promise<void> {
  const token = getCachedToken();
  clearCachedToken();
  if (!token) return;
  try {
    await loadGis();
    window.google?.accounts?.oauth2?.revoke(token);
  } catch {
    // Local sign-out still succeeds if revoke cannot run.
  }
}
