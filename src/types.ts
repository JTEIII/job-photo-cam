export type DriveItem = {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  trashed?: boolean;
  modifiedTime?: string;
  parents?: string[];
};

export type JobsRoot = {
  id: string;
  name: string;
};

export type JobYearGroup = {
  year: DriveItem;
  jobs: DriveItem[];
};

export type PhasePick = {
  jobId: string;
  jobName: string;
  folderId: string;
  folderName: string;
  folderPath: string;
  photosFolderId: string;
};

export type RecentPick = PhasePick & {
  usedAt: number;
};

export type MediaKind = "photo" | "video";

export type CapturedMedia = {
  id: string;
  kind: MediaKind;
  blob: Blob;
  mimeType: string;
  previewUrl: string;
};

export type UploadStatus = "queued" | "uploading" | "verifying" | "done" | "failed";

export type QueueFile = {
  id: string;
  batchId: string;
  kind: MediaKind;
  mimeType: string;
  blob: Blob;
  assignedName?: string;
  status: UploadStatus;
  progress: number;
  error?: string;
  sessionUrl?: string;
  driveFileId?: string;
  driveLink?: string;
  claimOwner?: string;
  claimExpiresAt?: number;
  finalChunkSent?: boolean;
  verifyUntil?: number;
  errorReason?: string;
  permanentFailure?: boolean;
  retryAttempt?: number;
  nextRetryAt?: number;
  possibleDuplicate?: boolean;
};

export type QueueBatch = {
  id: string;
  createdAt: number;
  note: string;
  jobId: string;
  jobName: string;
  folderId: string;
  folderName: string;
  folderPath: string;
  jobSlug: string;
  phaseSlug: string;
  status: "queued" | "uploading" | "done" | "failed";
};

export type Screen =
  | "setup"
  | "signin"
  | "home"
  | "settings"
  | "jobs"
  | "phases"
  | "capture"
  | "review"
  | "queue"
  | "success";
