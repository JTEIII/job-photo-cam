import { driveFolderUrl } from "../lib/folderLink";

type Props = {
  jobName: string;
  folderPath: string;
  folderId: string;
  fileCount: number;
  onHome: () => void;
  onQueue: () => void;
};

export function SuccessScreen({ jobName, folderPath, folderId, fileCount, onHome, onQueue }: Props) {
  const href = driveFolderUrl(folderId);
  return (
    <main className="app" data-testid="success-screen">
      <h1>Saved to Drive</h1>
      <section className="card stack">
        <div className="banner ok">
          {fileCount} file{fileCount === 1 ? "" : "s"} uploaded
        </div>
        <p data-testid="success-folder">
          {jobName} / {folderPath}
        </p>
        <a className="success-link" data-testid="success-link" href={href} target="_blank" rel="noreferrer">
          Open this folder in Google Drive
        </a>
      </section>
      <button type="button" data-testid="success-home" onClick={onHome}>
        Take more photos
      </button>
      <button type="button" className="secondary" onClick={onQueue}>
        See uploads
      </button>
    </main>
  );
}
