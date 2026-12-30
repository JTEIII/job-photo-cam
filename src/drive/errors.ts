export const PARENT_FOLDER_DENIED_MESSAGE =
  "Drive would not let this app add this file to that folder. The folder may be missing, or this app may not be allowed to add files there.";

export const FOLDER_NOT_FOUND_MESSAGE = "Drive could not find that folder. This file was not uploaded.";

export const ACCOUNT_CANNOT_ADD_MESSAGE =
  "This Google account cannot add files to that folder. This file was not uploaded.";

export const STORAGE_QUOTA_MESSAGE = "Google Drive is out of storage. This file was not uploaded.";

export const RATE_LIMIT_MESSAGE = "Google Drive asked the app to slow down. This file was not uploaded. Tap Retry in a moment.";

export const GENERIC_WRITE_FAILURE_MESSAGE = "Drive refused this upload. This file was not uploaded.";

export const OUTSIDE_JOBS_ROOT_MESSAGE = "This folder is outside your Jobs folders. Pick a job again.";

export type ParsedDriveError = {
  message: string;
  reason?: string;
};

const PARENT_DENIAL_REASONS = new Set(["appNotAuthorizedToFile", "insufficientFilePermissions", "notFound"]);
const PERMANENT_UPLOAD_REASONS = new Set([
  "storageQuotaExceeded",
  "appNotAuthorizedToFile",
  "insufficientFilePermissions",
  "notFound",
  "outsideJobsRoot",
]);

export function isPermanentUploadFailure(status: number, reason?: string): boolean {
  if (reason && PERMANENT_UPLOAD_REASONS.has(reason)) return true;
  return status === 404 && !reason;
}

export async function parseDriveErrorResponse(response: Response): Promise<ParsedDriveError> {
  try {
    const body = (await response.json()) as {
      error?: { message?: string; errors?: Array<{ reason?: string; message?: string }> };
    };
    const reason = body.error?.errors?.[0]?.reason;
    const message =
      body.error?.message || body.error?.errors?.[0]?.message || `Drive request failed (${response.status})`;
    return { message, reason };
  } catch {
    return { message: `Drive request failed (${response.status})` };
  }
}

export function explainDriveWriteError(status: number, reason?: string, rawMessage?: string): string {
  if (status === 401) return "Google sign-in expired. Tap Sign in again.";
  if (reason === "storageQuotaExceeded") return STORAGE_QUOTA_MESSAGE;
  if (status === 429 || reason === "rateLimitExceeded" || reason === "userRateLimitExceeded") return RATE_LIMIT_MESSAGE;
  if (status >= 500) return "Google Drive had a temporary problem. This file was not uploaded. Tap Retry in a moment.";
  if (reason === "appNotAuthorizedToFile") return PARENT_FOLDER_DENIED_MESSAGE;
  if (reason === "insufficientFilePermissions") return ACCOUNT_CANNOT_ADD_MESSAGE;
  if (reason === "notFound" || status === 404) return FOLDER_NOT_FOUND_MESSAGE;
  if (status === 403) return GENERIC_WRITE_FAILURE_MESSAGE;
  return rawMessage || `Upload failed (${status})`;
}

export function isParentAccessFailure(status: number, reason?: string): boolean {
  if (reason && PARENT_DENIAL_REASONS.has(reason)) return true;
  return status === 404 && !reason;
}
