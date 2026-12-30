const FOLDER_ID_RE = /^[a-zA-Z0-9_-]{10,}$/;

export function parseDriveFolderId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  if (FOLDER_ID_RE.test(raw) && !raw.includes("/")) return raw;

  try {
    const url = new URL(raw);
    const folderMatch = url.pathname.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (folderMatch?.[1]) return folderMatch[1];
    const idParam = url.searchParams.get("id");
    if (idParam && FOLDER_ID_RE.test(idParam)) return idParam;
  } catch {
    const loose = raw.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    if (loose?.[1]) return loose[1];
  }
  return null;
}

export function driveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${folderId}`;
}
