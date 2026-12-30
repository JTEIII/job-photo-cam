export const APP_NAME = "Job Photo Cam";
export const APP_VERSION = "0.1.5";

export const DRIVE_SCOPES = [
  "https://www.googleapis.com/auth/drive.file",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
].join(" ");

export const FOLDER_MIME = "application/vnd.google-apps.folder";

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "").trim();
}

export function getConfiguredJobsRootId(): string {
  return (import.meta.env.VITE_JOBS_ROOT_ID ?? "").trim();
}

export function isJobsRootLocked(): boolean {
  return getConfiguredJobsRootId().length > 0;
}

export function getBasePath(): string {
  const base = import.meta.env.BASE_URL || "/";
  return base.endsWith("/") ? base : `${base}/`;
}
