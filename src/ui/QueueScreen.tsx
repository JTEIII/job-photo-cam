import { statusLabel } from "../lib/format";
import type { QueueBatch, QueueFile } from "../types";

type Props = {
  batches: QueueBatch[];
  files: QueueFile[];
  online: boolean;
  onBack: () => void;
  onRetryAll: () => void;
  onRetryFile: (id: string) => void;
};

export function QueueScreen({ batches, files, online, onBack, onRetryAll, onRetryFile }: Props) {
  return (
    <main className="app" data-testid="queue-screen">
      <div className="topbar">
        <h1>Uploads</h1>
        <button type="button" className="ghost" onClick={onBack}>
          Back
        </button>
      </div>
      {!online ? <div className="banner offline">Waiting for a connection. Keep this app open when you can.</div> : null}
      {batches.map((batch) => {
        const batchFiles = files.filter((file) => file.batchId === batch.id);
        if (batchFiles.length === 0) return null;
        return (
          <section className="card" key={batch.id} data-testid={`batch-${batch.id}`}>
            <strong>
              {batch.jobName} · {batch.folderPath}
            </strong>
            {batch.note ? <p className="muted">Note: {batch.note}</p> : null}
            {batchFiles.map((file) => (
              <div className="file-row" key={file.id} data-testid={`queue-file-${file.id}`}>
                <div>
                  {file.assignedName || (file.kind === "video" ? "Video" : "Photo")} ·{" "}
                  <span
                    className={
                      file.status === "done"
                        ? "status-done"
                        : file.status === "failed"
                          ? "status-failed"
                          : file.status === "verifying"
                            ? "status-verifying"
                            : ""
                    }
                  >
                    {statusLabel(file.status, file.progress)}
                  </span>
                </div>
                <div className="progress" aria-hidden="true">
                  <span style={{ width: `${file.progress}%` }} />
                </div>
                {file.error ? <div className="muted">{file.error}</div> : null}
                {file.possibleDuplicate ? (
                  <div className="muted" data-testid={`possible-duplicate-${file.id}`}>
                    Possible duplicate, check Drive
                  </div>
                ) : null}
                {file.status === "failed" ? (
                  <button type="button" className="secondary" onClick={() => onRetryFile(file.id)}>
                    Retry
                  </button>
                ) : null}
              </div>
            ))}
          </section>
        );
      })}
      {files.some((file) => file.status === "failed") ? (
        <button type="button" data-testid="retry-all" onClick={onRetryAll}>
          Retry failed uploads
        </button>
      ) : null}
    </main>
  );
}
