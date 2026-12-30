import { afterEach, describe, expect, it, vi } from "vitest";
import { queryUploadStatus, startResumableSession, uploadBlobResumable, uploadChunks } from "../../src/drive/upload";

vi.mock("../../src/drive/googleAuth", () => ({
  getAccessToken: async () => "test-token",
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resumable uploads", () => {
  it("starts a session and reads the Location header", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200, headers: { Location: "https://upload.example/session-1" } })),
    );
    const url = await startResumableSession(
      {
        name: "123_example_st_framing_01.jpg",
        mimeType: "image/jpeg",
        parents: ["phase-1"],
        appProperties: { jobPhotoCamId: "file-1" },
      },
      3,
    );
    expect(url).toBe("https://upload.example/session-1");
  });

  it("uploads chunks and reports progress", async () => {
    const blob = new Blob(["hello world"], { type: "text/plain" });
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const range = new Headers(init?.headers).get("Content-Range");
      if (range?.startsWith("bytes 0-")) {
        return new Response(null, { status: 308, headers: { Range: "bytes=0-10" } });
      }
      return new Response(JSON.stringify({ id: "drive-1" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const progress: number[] = [];
    const file = await uploadChunks("https://upload.example/session-1", blob, 0, (item) => {
      progress.push(item.sent);
    });
    expect(file.id).toBe("drive-1");
    expect(progress.at(-1)).toBe(blob.size);
  });

  it("writes the final-chunk marker before sending the last chunk", async () => {
    const blob = new Blob(["hello world"], { type: "text/plain" });
    const order: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const range = new Headers(init?.headers).get("Content-Range");
        if (range?.startsWith("bytes 0-")) order.push("put");
        return new Response(JSON.stringify({ id: "drive-final" }), { status: 200 });
      }),
    );
    await uploadChunks(
      "https://upload.example/session-1",
      blob,
      0,
      undefined,
      async () => {
        order.push("marker");
      },
    );
    expect(order).toEqual(["marker", "put"]);
  });

  it("resumes from the last received byte", async () => {
    const blob = new Blob(["abcdefghij"], { type: "text/plain" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        const range = new Headers(init?.headers).get("Content-Range");
        if (range === "bytes */10") {
          return new Response(null, { status: 308, headers: { Range: "bytes=0-3" } });
        }
        return new Response(JSON.stringify({ id: "drive-2" }), { status: 200 });
      }),
    );
    const status = await queryUploadStatus("https://upload.example/session-2", 10);
    expect(status.nextByte).toBe(4);
    const result = await uploadBlobResumable({
      blob,
      sessionUrl: "https://upload.example/session-2",
      meta: {
        name: "clip.mp4",
        mimeType: "video/mp4",
        parents: ["phase-1"],
        appProperties: { jobPhotoCamId: "file-2" },
      },
    });
    expect(result.id).toBe("drive-2");
  });

  it("does not start a new session when a 404 session already created the file", async () => {
    const blob = new Blob(["abcdefghij"], { type: "text/plain" });
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      const range = new Headers(init?.headers).get("Content-Range");
      if (String(url).includes("/session-old") && range === "bytes */10") {
        return new Response(null, { status: 404 });
      }
      if (init?.method === "POST") {
        return new Response(null, { status: 200, headers: { Location: "https://upload.example/session-new" } });
      }
      return new Response(JSON.stringify({ id: "drive-dup" }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    let searches = 0;
    const result = await uploadBlobResumable({
      blob,
      sessionUrl: "https://upload.example/session-old",
      meta: {
        name: "clip.mp4",
        mimeType: "video/mp4",
        parents: ["phase-1"],
        appProperties: { jobPhotoCamId: "file-lag" },
      },
      recoverExisting: async () => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          searches += 1;
          if (searches >= 3) {
            return { id: "drive-finished", webViewLink: "https://drive.google.com/file/d/drive-finished" };
          }
        }
        return null;
      },
    });
    expect(result.id).toBe("drive-finished");
    expect(fetchMock.mock.calls.some((call) => call[1]?.method === "POST")).toBe(false);
    expect(searches).toBe(3);
  });
});
