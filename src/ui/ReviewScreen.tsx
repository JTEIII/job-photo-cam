import type { CapturedMedia } from "../types";

type Props = {
  destination: string;
  items: CapturedMedia[];
  note: string;
  onNote: (note: string) => void;
  onBack: () => void;
  onUpload: () => void;
  busy?: boolean;
};

export function ReviewScreen({ destination, items, note, onNote, onBack, onUpload, busy }: Props) {
  return (
    <main className="app" data-testid="review-screen">
      <div className="topbar">
        <h1>Review batch</h1>
        <button type="button" className="ghost" onClick={onBack}>
          Back
        </button>
      </div>
      <p data-testid="review-destination">{destination}</p>
      <div className="review-grid">
        {items.map((item) =>
          item.kind === "photo" ? (
            <img key={item.id} src={item.previewUrl} alt="" />
          ) : (
            <video key={item.id} src={item.previewUrl} muted />
          ),
        )}
      </div>
      <label className="field">
        Note for this batch (optional)
        <textarea
          data-testid="batch-note"
          value={note}
          onChange={(event) => onNote(event.target.value)}
          placeholder="Anything the office should know"
        />
      </label>
      <button type="button" data-testid="upload-batch" onClick={onUpload} disabled={busy || items.length === 0}>
        {busy ? "Saving…" : `Upload ${items.length} file${items.length === 1 ? "" : "s"}`}
      </button>
    </main>
  );
}
