import { useEffect, useRef, useState } from "react";
import {
  capturePhotoFromVideo,
  createRecorder,
  openRearCamera,
  recordUntilStop,
  stopStream,
} from "../capture/camera";
import { newId } from "../lib/ids";
import type { CapturedMedia, MediaKind } from "../types";

type Props = {
  destination: string;
  items: CapturedMedia[];
  onAdd: (item: CapturedMedia) => void;
  onDone: () => void;
  onBack: () => void;
};

export function CaptureScreen({ destination, items, onAdd, onDone, onBack }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const [mode, setMode] = useState<MediaKind>("photo");
  const [ready, setReady] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string>();
  const [fallback, setFallback] = useState(false);
  const [busyShot, setBusyShot] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      setError(undefined);
      setReady(false);
      stopStream(streamRef.current);
      try {
        const stream = await openRearCamera(mode === "video");
        if (cancelled) {
          stopStream(stream);
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          if (videoRef.current.readyState < 2) {
            await new Promise<void>((resolve) => {
              const video = videoRef.current;
              if (!video) {
                resolve();
                return;
              }
              const done = () => resolve();
              video.addEventListener("loadeddata", done, { once: true });
              window.setTimeout(done, 2000);
            });
          }
        }
        setReady(true);
        setFallback(false);
      } catch (err) {
        setFallback(true);
        setError(err instanceof Error ? err.message : "Could not open the camera.");
      }
    }
    void start();
    return () => {
      cancelled = true;
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, [mode]);

  async function takePhoto() {
    if (!videoRef.current || busyShot) return;
    setBusyShot(true);
    try {
      const blob = await capturePhotoFromVideo(videoRef.current);
      onAdd({
        id: newId(),
        kind: "photo",
        blob,
        mimeType: blob.type || "image/jpeg",
        previewUrl: URL.createObjectURL(blob),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not take that photo.");
    } finally {
      setBusyShot(false);
    }
  }

  async function toggleRecord() {
    const active = recorderRef.current;
    if (active && active.state === "recording") {
      active.stop();
      setRecording(false);
      return;
    }
    if (!streamRef.current) {
      setError("Camera is not ready yet. Wait for the preview, then try again.");
      return;
    }
    try {
      const recorder = createRecorder(streamRef.current);
      recorderRef.current = recorder;
      const finished = recordUntilStop(recorder);
      setRecording(true);
      const blob = await finished;
      recorderRef.current = null;
      if (blob.size === 0) throw new Error("The video recording was empty. Try again.");
      onAdd({
        id: newId(),
        kind: "video",
        blob,
        mimeType: blob.type || "video/mp4",
        previewUrl: URL.createObjectURL(blob),
      });
    } catch (err) {
      recorderRef.current = null;
      setRecording(false);
      setError(err instanceof Error ? err.message : "Video recording failed.");
    }
  }

  function onFallbackFiles(fileList: FileList | null) {
    if (!fileList) return;
    for (const file of Array.from(fileList)) {
      const kind: MediaKind = file.type.startsWith("video") ? "video" : "photo";
      onAdd({
        id: newId(),
        kind,
        blob: file,
        mimeType: file.type || (kind === "video" ? "video/mp4" : "image/jpeg"),
        previewUrl: URL.createObjectURL(file),
      });
    }
  }

  return (
    <main className="camera-screen" data-testid="capture-screen">
      <div className="topbar">
        <button type="button" className="ghost" onClick={onBack}>
          Back
        </button>
        <h1>Camera</h1>
        <button type="button" className="amber" data-testid="capture-done" onClick={onDone} disabled={items.length === 0}>
          Done ({items.length})
        </button>
      </div>
      <p className="muted">{destination}</p>
      {error ? <div className="banner offline">{error}</div> : null}
      <div className="preview">
        <video ref={videoRef} playsInline muted autoPlay data-testid="camera-preview" />
      </div>
      <div className="row">
        <button
          type="button"
          className={mode === "photo" ? "amber" : "secondary"}
          data-testid="mode-photo"
          onClick={() => setMode("photo")}
        >
          Photo
        </button>
        <button
          type="button"
          className={mode === "video" ? "amber" : "secondary"}
          data-testid="mode-video"
          onClick={() => setMode("video")}
        >
          Video
        </button>
      </div>
      <div className="shutter-row">
        <span>{items.length} in batch</span>
        {mode === "photo" ? (
          <button
            type="button"
            className="shutter"
            data-testid="shutter"
            aria-label="Take photo"
            disabled={!ready || busyShot}
            onClick={() => void takePhoto()}
          />
        ) : (
          <button
            type="button"
            className={`shutter ${recording ? "recording" : ""}`}
            data-testid="record-button"
            aria-label={recording ? "Stop recording" : "Start recording"}
            disabled={!ready}
            onClick={() => void toggleRecord()}
          />
        )}
        <span>{mode === "photo" ? "Photo" : recording ? "Recording" : "Video"}</span>
      </div>
      {fallback ? (
        <label className="field">
          Use the iPhone camera instead
          <input
            data-testid="fallback-capture"
            type="file"
            accept={mode === "video" ? "video/*" : "image/*"}
            capture="environment"
            onChange={(event) => onFallbackFiles(event.target.files)}
          />
          <span className="muted" data-testid="fallback-camera-warning">
            This opens the iPhone Camera app, which can also save the shot to the camera roll.
          </span>
        </label>
      ) : null}
      <div className="thumbs" data-testid="capture-thumbs">
        {items.map((item) =>
          item.kind === "photo" ? (
            <img key={item.id} src={item.previewUrl} alt="" />
          ) : (
            <video key={item.id} src={item.previewUrl} muted />
          ),
        )}
      </div>
    </main>
  );
}
