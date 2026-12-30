import type { JobsRoot, RecentPick } from "../types";

type Props = {
  jobsRoot?: JobsRoot;
  jobsRootError?: string;
  jobsError?: string;
  rootLocked: boolean;
  recents: RecentPick[];
  pendingCount: number;
  online: boolean;
  onPickRecent: (pick: RecentPick) => void;
  onChooseJob: () => void;
  onOpenQueue: () => void;
  onOpenSettings: () => void;
};

export function HomeScreen({
  jobsRoot,
  jobsRootError,
  jobsError,
  rootLocked,
  recents,
  pendingCount,
  online,
  onPickRecent,
  onChooseJob,
  onOpenQueue,
  onOpenSettings,
}: Props) {
  return (
    <main className="app" data-testid="home-screen">
      <div className="topbar">
        <h1>Job Photo Cam</h1>
        <button type="button" className="ghost" data-testid="settings-button" onClick={onOpenSettings}>
          Settings
        </button>
      </div>
      {!online ? <div className="banner offline">No signal. Photos will wait here and upload later.</div> : null}
      {pendingCount > 0 ? (
        <button type="button" className="amber" data-testid="open-queue" onClick={onOpenQueue}>
          {pendingCount} file{pendingCount === 1 ? "" : "s"} waiting to upload
        </button>
      ) : null}
      <section className="card stack">
        <p className="muted">Jobs parent folder</p>
        <strong data-testid="home-jobs-root">{jobsRoot ? jobsRoot.name : rootLocked ? "Loading…" : "Not chosen yet"}</strong>
        {jobsRootError ? <div className="banner offline">{jobsRootError}</div> : null}
        {jobsError ? <div className="banner offline">{jobsError}</div> : null}
        {!jobsRoot && !rootLocked ? (
          <p>Open Settings and pick the parent folder that holds year folders such as 2026 Properties.</p>
        ) : null}
      </section>
      {recents.length > 0 ? (
        <section className="stack">
          <h2>Recent</h2>
          <div className="list">
            {recents.map((pick) => (
              <button
                type="button"
                className="choice"
                key={pick.folderId}
                data-testid={`recent-${pick.folderId}`}
                onClick={() => onPickRecent(pick)}
              >
                <span>
                  {pick.jobName}
                  <br />
                  <small>{pick.folderPath}</small>
                </span>
                <span>Shoot</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <button type="button" data-testid="choose-job" onClick={onChooseJob} disabled={!jobsRoot || Boolean(jobsRootError)}>
        Choose a job
      </button>
    </main>
  );
}
