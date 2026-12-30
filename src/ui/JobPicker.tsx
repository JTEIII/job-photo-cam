import type { DriveItem } from "../types";

type Props = {
  jobs: DriveItem[];
  busy: boolean;
  error?: string;
  onBack: () => void;
  onPick: (job: DriveItem) => void;
};

export function JobPicker({ jobs, busy, error, onBack, onPick }: Props) {
  return (
    <main className="app" data-testid="job-picker">
      <div className="topbar">
        <h1>Choose a job</h1>
        <button type="button" className="ghost" onClick={onBack}>
          Back
        </button>
      </div>
      {error ? <div className="banner offline">{error}</div> : null}
      {busy ? <p>Loading jobs from Drive…</p> : null}
      <div className="list">
        {jobs.map((job) => (
          <button
            type="button"
            className="choice"
            key={job.id}
            data-testid={`job-${job.id}`}
            onClick={() => onPick(job)}
          >
            {job.name}
            <span>Open</span>
          </button>
        ))}
      </div>
      {!busy && jobs.length === 0 ? <p>No job folders found in the Jobs folder.</p> : null}
    </main>
  );
}
