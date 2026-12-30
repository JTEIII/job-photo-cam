export function slugify(value: string, stripLeadingNumber = false): string {
  let text = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  if (stripLeadingNumber) {
    text = text.replace(/^\d+\s+/, "");
  }
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
}

export function jobSlug(jobName: string): string {
  return slugify(jobName, false) || "job";
}

export function phaseSlug(folderPath: string): string {
  const parts = folderPath
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part && part.toLowerCase() !== "photos")
    .map((part) => slugify(part, true))
    .filter(Boolean);
  return parts.join("_") || "photos";
}
