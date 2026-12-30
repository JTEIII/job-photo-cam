export function extensionFor(mimeType: string, kind: "photo" | "video"): string {
  const mime = mimeType.toLowerCase();
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("heic") || mime.includes("heif")) return "heic";
  if (mime.includes("quicktime") || mime.includes("mov")) return "mov";
  if (mime.includes("webm")) return "webm";
  if (mime.includes("mp4") || mime.includes("mpeg")) return kind === "video" ? "mp4" : "jpg";
  if (kind === "video") return "mp4";
  return "jpg";
}

export function padIndex(n: number): string {
  return String(n).padStart(2, "0");
}

export function fileNameFor(
  jobSlug: string,
  phaseSlug: string,
  index: number,
  ext: string,
): string {
  return `${jobSlug}_${phaseSlug}_${padIndex(index)}.${ext}`;
}

export function highestIndex(
  existingNames: string[],
  jobSlug: string,
  phaseSlug: string,
): number {
  const prefix = `${jobSlug}_${phaseSlug}_`;
  let max = 0;
  for (const name of existingNames) {
    if (!name.startsWith(prefix)) continue;
    const rest = name.slice(prefix.length);
    const match = rest.match(/^(\d+)\./);
    if (!match) continue;
    const value = Number.parseInt(match[1], 10);
    if (Number.isFinite(value) && value > max) max = value;
  }
  return max;
}

export function nextIndex(
  existingNames: string[],
  jobSlug: string,
  phaseSlug: string,
): number {
  return highestIndex(existingNames, jobSlug, phaseSlug) + 1;
}

export function assignNames(
  existingNames: string[],
  jobSlug: string,
  phaseSlug: string,
  items: { mimeType: string; kind: "photo" | "video" }[],
): string[] {
  const used = new Set(existingNames);
  let index = nextIndex(existingNames, jobSlug, phaseSlug);
  const names: string[] = [];
  for (const item of items) {
    const ext = extensionFor(item.mimeType, item.kind);
    let name = fileNameFor(jobSlug, phaseSlug, index, ext);
    while (used.has(name)) {
      index += 1;
      name = fileNameFor(jobSlug, phaseSlug, index, ext);
    }
    used.add(name);
    names.push(name);
    index += 1;
  }
  return names;
}
