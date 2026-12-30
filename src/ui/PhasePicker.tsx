import type { DriveItem } from "../types";

type Props = {
  jobName: string;
  pathLabel: string;
  folders: DriveItem[];
  busy: boolean;
  error?: string;
  canUseCurrent: boolean;
  onBack: () => void;
  onOpen: (folder: DriveItem) => void;
  onUseCurrent: () => void;
};

export function PhasePicker({
  jobName,
  pathLabel,
  folders,
  busy,
  error,
  canUseCurrent,
  onBack,
  onOpen,
  onUseCurrent,
}: Props) {
  return (
    <main className="app" data-testid="phase-picker">
      <div className="topbar">
        <h1>{jobName}</h1>
        <button type="button" className="ghost" onClick={onBack}>
          Back
        </button>
      </div>
      <p className="muted" data-testid="phase-path">
        {pathLabel}
      </p>
      {error ? <div className="banner offline">{error}</div> : null}
      {busy ? <p>Loading folders…</p> : null}
      {canUseCurrent ? (
        <button type="button" className="amber" data-testid="use-this-folder" onClick={onUseCurrent}>
          Use this folder
        </button>
      ) : null}
      <div className="list">
        {folders.map((folder) => (
          <button
            type="button"
            className="choice"
            key={folder.id}
            data-testid={`phase-${folder.id}`}
            onClick={() => onOpen(folder)}
          >
            {folder.name}
            <span>Open</span>
          </button>
        ))}
      </div>
    </main>
  );
}
