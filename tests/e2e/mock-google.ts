import type { BrowserContext, Page, Route } from "@playwright/test";

type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  description?: string;
  appProperties?: Record<string, string>;
  webViewLink?: string;
  modifiedTime?: string;
};

const FOLDER = "application/vnd.google-apps.folder";

export type FakeDrive = {
  files: DriveFile[];
  denyWriteParents?: string[];
  cannotAddParents?: string[];
};

export function createFakeDrive(): FakeDrive {
  return {
    files: [
      { id: "jobs-root", name: "Jobs", mimeType: FOLDER, parents: ["root"] },
      { id: "year-2026", name: "2026 Properties", mimeType: FOLDER, parents: ["jobs-root"] },
      { id: "year-2025", name: "2025 Properties", mimeType: FOLDER, parents: ["jobs-root"] },
      { id: "archive", name: "Archive", mimeType: FOLDER, parents: ["jobs-root"] },
      {
        id: "job-1",
        name: "123 Example St",
        mimeType: FOLDER,
        parents: ["year-2026"],
        modifiedTime: "2026-12-20T12:00:00.000Z",
      },
      {
        id: "job-older",
        name: "45 Sample Rd",
        mimeType: FOLDER,
        parents: ["year-2026"],
        modifiedTime: "2026-06-01T12:00:00.000Z",
      },
      { id: "photos-older", name: "Photos", mimeType: FOLDER, parents: ["job-older"] },
      { id: "job-nophotos", name: "Office Notes", mimeType: FOLDER, parents: ["year-2026"] },
      {
        id: "job-prior",
        name: "88 Sample Ave",
        mimeType: FOLDER,
        parents: ["year-2025"],
        modifiedTime: "2025-11-01T12:00:00.000Z",
      },
      { id: "photos-prior", name: "Photos", mimeType: FOLDER, parents: ["job-prior"] },
      { id: "phase-prior", name: "01 Planning", mimeType: FOLDER, parents: ["photos-prior"] },
      { id: "photos-1", name: "Photos", mimeType: FOLDER, parents: ["job-1"] },
      { id: "phase-planning", name: "01 Planning", mimeType: FOLDER, parents: ["photos-1"] },
      { id: "phase-framing", name: "10 Framing", mimeType: FOLDER, parents: ["photos-1"] },
      { id: "phase-drywall", name: "Drywall", mimeType: FOLDER, parents: ["phase-framing"] },
      { id: "phase-closing", name: "23 Closing", mimeType: FOLDER, parents: ["photos-1"] },
      { id: "personal", name: "Personal", mimeType: FOLDER, parents: ["root"] },
      { id: "personal-phase", name: "Notes", mimeType: FOLDER, parents: ["personal"] },
      {
        id: "existing-1",
        name: "123_example_st_framing_drywall_01.jpg",
        mimeType: "image/jpeg",
        parents: ["phase-drywall"],
      },
    ],
  };
}

function json(route: Route, body: unknown, status = 200, headers: Record<string, string> = {}) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers,
    body: JSON.stringify(body),
  });
}

export async function mockGoogle(target: Page | BrowserContext, drive: FakeDrive) {
  const sessions = new Map<string, { meta: DriveFile; received: number; size: number }>();

  await target.route("https://accounts.google.com/gsi/client", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: `
        window.google = {
          accounts: {
            oauth2: {
              initTokenClient(config) {
                return {
                  requestAccessToken() {
                    config.callback({
                      access_token: "test-token",
                      expires_in: 3600,
                      scope: config.scope || ""
                    });
                  }
                };
              },
              revoke(_token, done) { if (done) done(); }
            }
          }
        };
      `,
    });
  });

  await target.route("https://www.googleapis.com/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();

    if (url.pathname === "/drive/v3/files" && method === "GET") {
      const q = url.searchParams.get("q") || "";
      const parent = q.match(/'([^']+)' in parents/)?.[1];
      const clientId = q.match(/value='([^']+)'/)?.[1];
      let files = drive.files;
      if (parent) files = files.filter((file) => file.parents.includes(parent));
      if (clientId) files = files.filter((file) => file.appProperties?.jobPhotoCamId === clientId);
      return json(route, {
        files: files.map((file) => ({
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          modifiedTime: file.modifiedTime,
          webViewLink: file.webViewLink || `https://drive.google.com/file/d/${file.id}`,
        })),
      });
    }

    const fileMatch = url.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (fileMatch && method === "GET") {
      const file = drive.files.find((item) => item.id === fileMatch[1]);
      if (!file) return json(route, { error: { message: "Not found", errors: [{ reason: "notFound" }] } }, 404);
      return json(route, {
        ...file,
        trashed: false,
      });
    }

    if (url.pathname === "/upload/drive/v3/files" && method === "POST") {
      const meta = request.postDataJSON() as {
        name: string;
        mimeType: string;
        parents: string[];
        description?: string;
        appProperties?: Record<string, string>;
      };
      const parentId = meta.parents?.[0];
      if (parentId && (drive.denyWriteParents ?? []).includes(parentId)) {
        return json(
          route,
          {
            error: {
              code: 403,
              message: `The user has not granted the app write access to the file ${parentId}.`,
              errors: [{ reason: "appNotAuthorizedToFile" }],
            },
          },
          403,
        );
      }
      const sessionId = `session-${sessions.size + 1}`;
      sessions.set(sessionId, {
        meta: {
          id: `file-${drive.files.length + 1}`,
          name: meta.name,
          mimeType: meta.mimeType,
          parents: meta.parents,
          description: meta.description,
          appProperties: meta.appProperties,
        },
        received: 0,
        size: Number(request.headers()["x-upload-content-length"] || 0),
      });
      return route.fulfill({
        status: 200,
        headers: {
          Location: `https://www.googleapis.com/upload/drive/v3/session/${sessionId}`,
          "Access-Control-Expose-Headers": "Location",
        },
        body: "",
      });
    }

    const sessionMatch = url.pathname.match(/^\/upload\/drive\/v3\/session\/([^/]+)$/);
    if (sessionMatch && method === "PUT") {
      const session = sessions.get(sessionMatch[1]);
      if (!session) return route.fulfill({ status: 404, body: "missing" });
      const range = request.headers()["content-range"] || "";
      if (range.startsWith("bytes */")) {
        if (session.received >= session.size && session.size > 0) {
          return json(route, { id: session.meta.id, webViewLink: `https://drive.google.com/file/d/${session.meta.id}` });
        }
        return route.fulfill({
          status: 308,
          headers: session.received > 0 ? { Range: `bytes=0-${session.received - 1}` } : {},
          body: "",
        });
      }
      const chunk = request.postDataBuffer() || Buffer.alloc(0);
      session.received += chunk.length;
      if (session.received >= session.size) {
        drive.files.push({
          ...session.meta,
          webViewLink: `https://drive.google.com/file/d/${session.meta.id}`,
        });
        return json(route, {
          id: session.meta.id,
          name: session.meta.name,
          webViewLink: `https://drive.google.com/file/d/${session.meta.id}`,
        });
      }
      return route.fulfill({
        status: 308,
        headers: { Range: `bytes=0-${session.received - 1}` },
        body: "",
      });
    }

    return route.fulfill({ status: 404, body: `Unhandled ${method} ${url.pathname}` });
  });
}
