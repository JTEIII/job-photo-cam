export type CameraMode = "photo" | "video";

export function pickRecorderMimeType(): string {
  const candidates = [
    "video/mp4;codecs=avc1.42000a,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  if (typeof MediaRecorder === "undefined") return "";
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

export async function openRearCamera(withAudio: boolean): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot open the camera.");
  }
  const video: MediaTrackConstraints = {
    facingMode: { ideal: "environment" },
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  };
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: withAudio,
      video,
    });
  } catch (error) {
    if (withAudio) {
      return navigator.mediaDevices.getUserMedia({ audio: false, video });
    }
    throw error;
  }
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => track.stop());
}

export async function capturePhotoFromVideo(video: HTMLVideoElement): Promise<Blob> {
  const track = (video.srcObject as MediaStream | null)?.getVideoTracks()[0];
  const ImageCaptureCtor = (
    window as unknown as {
      ImageCapture?: new (track: MediaStreamTrack) => { takePhoto: () => Promise<Blob> };
    }
  ).ImageCapture;
  if (track && ImageCaptureCtor) {
    try {
      const capture = new ImageCaptureCtor(track);
      const blob = await capture.takePhoto();
      if (blob && blob.size > 0) return blob;
    } catch {
      // Fall back to a canvas snapshot of the live preview.
    }
  }

  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not capture a photo.");
  ctx.drawImage(video, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("Could not capture a photo.");
  return blob;
}

export function createRecorder(stream: MediaStream): MediaRecorder {
  const mimeType = pickRecorderMimeType();
  const options: MediaRecorderOptions = {
    videoBitsPerSecond: 8_000_000,
  };
  if (mimeType) options.mimeType = mimeType;
  return new MediaRecorder(stream, options);
}

export function recordUntilStop(recorder: MediaRecorder): Promise<Blob> {
  const chunks: BlobPart[] = [];
  return new Promise((resolve, reject) => {
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = () => reject(new Error("Video recording failed."));
    recorder.onstop = () => {
      const type = recorder.mimeType || "video/mp4";
      resolve(new Blob(chunks, { type }));
    };
    recorder.start(250);
  });
}
