import { describe, expect, it, vi } from "vitest";
import { pickRecorderMimeType } from "../../src/capture/camera";

describe("camera helpers", () => {
  it("prefers mp4 when the browser can record it", () => {
    vi.stubGlobal("MediaRecorder", {
      isTypeSupported: (type: string) => type === "video/mp4" || type.startsWith("video/mp4"),
    });
    expect(pickRecorderMimeType()).toMatch(/mp4/);
  });
});
