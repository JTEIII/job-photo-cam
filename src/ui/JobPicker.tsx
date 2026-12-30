import { useMemo, useRef, useState } from "react";
import { hiddenYearJobs, visibleYearGroups } from "../lib/jobs";
import type { DriveItem, JobYearGroup } from "../types";

type Props = {
  groups: JobYearGroup[];
  hiddenIds: string[];
  busy: boolean;
  error?: string;
  onBack: () => void;
  onPick: (job: DriveItem) => void;
  onHide: (jobId: string) => void;
  onUnhide: (jobId: string) => void;
};

const LONG_PRESS_MS = 500;

export function JobPicker({ groups, hiddenIds, busy, error, onBack, onPick, onHide, onUnhide }: Props) {
  const [showHidden, setShowHidden] = useState(false);
  const [yearFilter, setYearFilter] = useState("all");
  const pressTimer = useRef<number>(0);
  const longPressed = useRef(false);
  const visibleGroups = useMemo(() => visibleYearGroups(groups, hiddenIds), [groups, hiddenIds]);
  const hidden = hiddenYearJobs(groups, hiddenIds);
  const shownGroups = yearFilter === "all" ? visibleGroups : visibleGroups.filter((group) => group.year.id === yearFilter);
  const shownHidden =
    yearFilter === "all"
      ? hidden
      : hidden.filter((job) =>
          groups.some((group) => group.year.id === yearFilter && group.jobs.some((item) => item.id === job.id)),
        );
  const visibleCount = shownGroups.reduce((count, group) => count + group.jobs.length, 0);

  function startPress(jobId: string) {
    longPressed.current = false;
    window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      onHide(jobId);
    }, LONG_PRESS_MS);
  }

  function endPress() {
    window.clearTimeout(pressTimer.current);
  }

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
      {groups.length > 0 ? (
        <div className="year-chips" data-testid="year-chips">
          <button
            type="button"
            className={yearFilter === "all" ? "active" : ""}
            data-testid="year-chip-all"
            onClick={() => setYearFilter("all")}
          >
            All years
          </button>
          {groups.map((group) => (
            <button
              type="button"
              key={group.year.id}
              className={yearFilter === group.year.id ? "active" : ""}
              data-testid={`year-chip-${group.year.id}`}
              onClick={() => setYearFilter(group.year.id)}
            >
              {group.year.name}
            </button>
          ))}
        </div>
      ) : null}
      {shownGroups.map((group) => (
        <section className="stack year-group" key={group.year.id} data-testid={`year-group-${group.year.id}`}>
          <h2>{group.year.name}</h2>
          <div className="list">
            {group.jobs.map((job) => (
              <div className="job-row" key={job.id}>
                <button
                  type="button"
                  className="choice"
                  data-testid={`job-${job.id}`}
                  onClick={() => {
                    if (longPressed.current) {
                      longPressed.current = false;
                      return;
                    }
                    onPick(job);
                  }}
                  onPointerDown={() => startPress(job.id)}
                  onPointerUp={endPress}
                  onPointerLeave={endPress}
                  onPointerCancel={endPress}
                >
                  {job.name}
                </button>
                <button
                  type="button"
                  className="ghost job-hide"
                  data-testid={`hide-job-${job.id}`}
                  onClick={() => onHide(job.id)}
                >
                  Hide
                </button>
              </div>
            ))}
          </div>
          {!busy && group.jobs.length === 0 ? <p className="muted">No current jobs in this year.</p> : null}
        </section>
      ))}
      {!busy && groups.length === 0 ? (
        <p>No year folders found. Year folders are named like 2026 Properties.</p>
      ) : null}
      {!busy && groups.length > 0 && visibleCount === 0 ? (
        <p>No current jobs found. A job folder needs a Photos folder inside it.</p>
      ) : null}
      {showHidden && shownHidden.length > 0 ? (
        <section className="stack" data-testid="hidden-jobs">
          <h2>Hidden jobs</h2>
          <div className="list">
            {shownHidden.map((job) => (
              <div className="job-row" key={job.id}>
                <button type="button" className="choice" data-testid={`job-${job.id}`} onClick={() => onPick(job)}>
                  {job.name}
                </button>
                <button
                  type="button"
                  className="ghost job-hide"
                  data-testid={`unhide-job-${job.id}`}
                  onClick={() => onUnhide(job.id)}
                >
                  Unhide
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      <button
        type="button"
        className="secondary"
        data-testid="show-hidden-jobs"
        onClick={() => setShowHidden((current) => !current)}
      >
        {showHidden ? "Hide finished jobs" : "Show hidden"}
      </button>
    </main>
  );
}
