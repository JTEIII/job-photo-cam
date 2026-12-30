export function folderLabel(path: string, fallback: string): string {
  return path || fallback;
}

export function statusLabel(status: string, progress: number): string {
  if (status === "queued") return "Queued";
  if (status === "uploading") return `Uploading ${progress}%`;
  if (status === "verifying") return "Checking Drive";
  if (status === "done") return "Done";
  if (status === "failed") return "Failed";
  return status;
}
