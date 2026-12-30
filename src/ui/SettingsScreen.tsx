import { useState } from "react";
import type { DriveItem, JobsRoot } from "../types";

type Props = {
  jobsRoot?: JobsRoot;
  rootLocked: boolean;
  folders: DriveItem[];
  pathLabel: string;
  busy: boolean;
  error?: string;
  onBack: () => void;
  onBrowseRoot: () => void;
  onOpenFolder: (folder: DriveItem) => void;
  onUseCurrent: () => void;
  onPaste: (value: string) => void;
  onSignOut: () => void;
};

export function SettingsScreen({
  jobsRoot,
  rootLocked,
  folders,
  pathLabel,
  busy,
  error,
  onBack,
  onBrowseRoot,
  onOpenFolder,
  onUseCurrent,
  onPaste,
  onSignOut,
}: Props) {
  const [paste, setPaste] = useState("");
  return (
    <main className="app" data-testid="settings-screen">
      <div className="topbar">
        <h1>Settings</h1>
        <button type="button" className="ghost" onClick={onBack}>
          Back
        </button>
      </div>
      <section className="card stack">
        <p className="muted">Current Jobs folder</p>
        <strong data-testid="jobs-root-name">{jobsRoot?.name ?? "None yet"}</strong>
        {rootLocked ? (
          <p>
            This build uses the parent folder set for the app. Year folders such as 2026 Properties appear automatically.
            Job folders stay in Drive.
          </p>
        ) : (
          <p>
            Pick the parent folder that holds year folders such as 2026 Properties. This app never creates, moves, or
            deletes Drive folders.
          </p>
        )}
      </section>
      {rootLocked ? null : (
        <>
          <section className="card stack">
            <h2>Paste a folder link</h2>
            <label className="field">
              Drive folder link or ID
              <input
                data-testid="folder-link-input"
                type="text"
                value={paste}
                onChange={(event) => setPaste(event.target.value)}
                placeholder="https://drive.google.com/drive/folders/…"
              />
            </label>
            <button type="button" data-testid="save-folder-link" onClick={() => onPaste(paste)} disabled={busy}>
              Use this folder
            </button>
          </section>
          <section className="card stack">
            <div className="topbar">
              <h2>Or browse Drive</h2>
              <button type="button" className="secondary" data-testid="browse-drive" onClick={onBrowseRoot} disabled={busy}>
                Start at My Drive
              </button>
            </div>
            <p className="muted" data-testid="browse-path">
              {pathLabel}
            </p>
            {error ? <div className="banner offline">{error}</div> : null}
            <div className="list">
              {folders.map((folder) => (
                <button
                  type="button"
                  className="choice"
                  key={folder.id}
                  data-testid={`browse-folder-${folder.id}`}
                  onClick={() => onOpenFolder(folder)}
                >
                  {folder.name}
                  <span>Open</span>
                </button>
              ))}
            </div>
            <button type="button" data-testid="use-current-folder" onClick={onUseCurrent} disabled={busy}>
              Use the folder I am in
            </button>
          </section>
        </>
      )}
      {rootLocked && error ? <div className="banner offline">{error}</div> : null}
      <button type="button" className="secondary" data-testid="sign-out" onClick={onSignOut}>
        Sign out
      </button>
    </main>
  );
}
