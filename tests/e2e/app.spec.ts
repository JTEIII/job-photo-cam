import { expect, test } from "@playwright/test";
import { createFakeDrive, mockGoogle } from "./mock-google";

async function signInAndPickRoot(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByTestId("signin-button").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("home-jobs-root")).toHaveText("Jobs");
  await expect(page.getByTestId("choose-job")).toBeEnabled();
}

async function chooseDrywall(page: import("@playwright/test").Page) {
  await page.getByTestId("choose-job").click();
  await page.getByTestId("job-job-1").click();
  await expect(page.getByTestId("phase-picker")).toBeVisible();
  await page.getByTestId("phase-phase-framing").click();
  await page.getByTestId("phase-phase-drywall").click();
  await page.getByTestId("use-this-folder").click();
  await expect(page.getByTestId("capture-screen")).toBeVisible();
}

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(["camera", "microphone"]);
  const drive = createFakeDrive();
  await mockGoogle(page, drive);
});

test("signs in, picks a nested phase, captures a photo, and uploads it", async ({ page }) => {
  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await expect(page.getByTestId("shutter")).toBeEnabled({ timeout: 15000 });
  await page.getByTestId("shutter").click();
  await expect(page.getByTestId("capture-thumbs").locator("img")).toHaveCount(1);
  await page.getByTestId("capture-done").click();
  await expect(page.getByTestId("review-screen")).toBeVisible();
  await page.getByTestId("batch-note").fill("North wall after demo");
  await page.getByTestId("upload-batch").click();
  await expect(page.getByTestId("success-screen")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("success-folder")).toContainText("123 Example St");
  await expect(page.getByTestId("success-folder")).toContainText("Drywall");
  await expect(page.getByTestId("success-link")).toHaveAttribute(
    "href",
    "https://drive.google.com/drive/folders/phase-drywall",
  );
});

test("records a short video in a batch", async ({ page }) => {
  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await page.getByTestId("mode-video").click();
  await expect(page.getByTestId("record-button")).toBeEnabled({ timeout: 15000 });
  await expect
    .poll(async () => page.getByTestId("camera-preview").evaluate((video: HTMLVideoElement) => video.videoWidth))
    .toBeGreaterThan(0);
  await page.getByTestId("record-button").click();
  await expect(page.getByRole("button", { name: "Stop recording" })).toBeVisible();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Stop recording" }).click();
  await expect(page.getByTestId("capture-thumbs").locator("video")).toHaveCount(1, { timeout: 10000 });
});

test("keeps a batch queued while offline and uploads when back online", async ({ page, context }) => {
  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await expect(page.getByTestId("shutter")).toBeEnabled({ timeout: 15000 });
  await page.getByTestId("shutter").click();
  await page.getByTestId("capture-done").click();
  await context.setOffline(true);
  await page.getByTestId("upload-batch").click();
  await expect(page.getByTestId("queue-screen")).toBeVisible();
  await expect(page.getByText("Queued")).toBeVisible();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByTestId("success-screen").or(page.getByText("Done"))).toBeVisible({ timeout: 15000 });
});

test("shows a clear error when Drive refuses to add a file to the phase folder", async ({ page }) => {
  const drive = createFakeDrive();
  drive.denyWriteParents = ["phase-drywall"];
  await mockGoogle(page, drive);
  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await expect(page.getByTestId("shutter")).toBeEnabled({ timeout: 15000 });
  await page.getByTestId("shutter").click();
  await page.getByTestId("capture-done").click();
  await page.getByTestId("upload-batch").click();
  await expect(page.getByTestId("queue-screen")).toBeVisible();
  await expect(page.locator(".status-failed")).toHaveText("Failed", { timeout: 15000 });
  await expect(page.getByText("Drive would not let this app add this file to that folder")).toBeVisible();
  await expect(page.getByTestId("success-screen")).toHaveCount(0);
});

test("keeps refused shots after reload and retries each one once", async ({ page }) => {
  test.setTimeout(60000);
  const drive = createFakeDrive();
  drive.denyWriteParents = ["phase-drywall"];
  await mockGoogle(page, drive);
  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await expect(page.getByTestId("shutter")).toBeEnabled({ timeout: 15000 });
  await page.getByTestId("shutter").click();
  await expect(page.getByTestId("capture-thumbs").locator("img")).toHaveCount(1);
  await expect(page.getByTestId("shutter")).toBeEnabled();
  await page.getByTestId("shutter").click();
  await expect(page.getByTestId("capture-thumbs").locator("img")).toHaveCount(2);
  await page.getByTestId("capture-done").click();
  await page.getByTestId("upload-batch").click();
  await expect(page.getByTestId("queue-screen")).toBeVisible();
  await expect(page.locator(".status-failed")).toHaveCount(2, { timeout: 15000 });
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.getByTestId("open-queue").click();
  await expect(page.getByTestId("queue-screen")).toBeVisible();
  await expect(page.locator(".status-failed")).toHaveCount(2, { timeout: 15000 });
  drive.denyWriteParents = [];
  await page.getByTestId("retry-all").click();
  await expect(page.locator(".status-done")).toHaveCount(2, { timeout: 30000 });
  const uploaded = drive.files.filter((file) => file.appProperties?.jobPhotoCamId);
  expect(uploaded).toHaveLength(2);
  expect(new Set(uploaded.map((file) => file.appProperties?.jobPhotoCamId)).size).toBe(2);
});

test("uploads a queued shot once when two tabs come back online", async ({ page, context }) => {
  const drive = createFakeDrive();
  await page.unroute("https://accounts.google.com/gsi/client");
  await page.unroute("https://www.googleapis.com/**");
  await mockGoogle(context, drive);

  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await expect(page.getByTestId("shutter")).toBeEnabled({ timeout: 15000 });
  await page.getByTestId("shutter").click();
  await page.getByTestId("capture-done").click();

  const page2 = await context.newPage();
  await page2.goto("/");
  await page2.getByTestId("signin-button").click();
  await expect(page2.getByTestId("home-screen")).toBeVisible();

  await context.setOffline(true);
  await page.getByTestId("upload-batch").click();
  await expect(page.getByTestId("queue-screen")).toBeVisible();
  await expect(page.getByText("Queued")).toBeVisible();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page2.evaluate(() => window.dispatchEvent(new Event("online")));

  await expect
    .poll(async () => {
      return page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open("job-photo-cam");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const files = await new Promise<Array<{ status: string }>>((resolve, reject) => {
          const tx = db.transaction("files", "readonly");
          const req = tx.objectStore("files").getAll();
          req.onsuccess = () => resolve(req.result as Array<{ status: string }>);
          req.onerror = () => reject(req.error);
        });
        db.close();
        return files[0]?.status ?? "";
      });
    })
    .toMatch(/uploading|done/);

  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect
    .poll(async () => {
      return page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open("job-photo-cam");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const files = await new Promise<Array<{ status: string }>>((resolve, reject) => {
          const tx = db.transaction("files", "readonly");
          const req = tx.objectStore("files").getAll();
          req.onsuccess = () => resolve(req.result as Array<{ status: string }>);
          req.onerror = () => reject(req.error);
        });
        db.close();
        return files[0]?.status ?? "";
      });
    }, { timeout: 20000 })
    .toBe("done");

  const openQueue = page.getByTestId("open-queue");
  if (await openQueue.count()) {
    await openQueue.click();
    await expect(page.getByTestId("queue-screen")).toBeVisible();
    await expect(page.locator(".status-done")).toHaveText("Done");
    await expect(page.getByText("Uploading")).toHaveCount(0);
    await expect(page.getByText("Queued")).toHaveCount(0);
  }

  const uploaded = drive.files.filter((file) => file.appProperties?.jobPhotoCamId);
  expect(uploaded).toHaveLength(1);
  await page2.close();
});

test("reuses a recent job and phase pick", async ({ page }) => {
  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.getByTestId("recent-phase-drywall").click();
  await expect(page.getByTestId("capture-screen")).toBeVisible();
});

async function writeStore(page: import("@playwright/test").Page, store: string, value: unknown) {
  await page.evaluate(
    async ({ storeName, row }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("job-photo-cam");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).put(row);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { storeName: store, row: value },
  );
}

test("drops Recent picks that sit outside the locked Jobs parent", async ({ page }) => {
  await signInAndPickRoot(page);
  await writeStore(page, "kv", {
    key: "recents",
    value: [
      {
        jobId: "job-1",
        jobName: "123 Example St",
        folderId: "phase-drywall",
        folderName: "Drywall",
        folderPath: "Photos/10 Framing/Drywall",
        photosFolderId: "photos-1",
        usedAt: 2,
      },
      {
        jobId: "personal",
        jobName: "Personal",
        folderId: "personal-phase",
        folderName: "Notes",
        folderPath: "Notes",
        photosFolderId: "personal",
        usedAt: 1,
      },
    ],
  });
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("recent-phase-drywall")).toBeVisible();
  await expect(page.getByTestId("recent-personal-phase")).toHaveCount(0);
  await expect(page.getByText("Personal")).toHaveCount(0);
});

test("holds a queued upload aimed outside the locked Jobs parent", async ({ page }) => {
  const drive = createFakeDrive();
  await mockGoogle(page, drive);
  await signInAndPickRoot(page);
  await writeStore(page, "batches", {
    id: "batch-outside",
    createdAt: 1,
    note: "",
    jobId: "personal",
    jobName: "Personal",
    folderId: "personal-phase",
    folderName: "Notes",
    folderPath: "Notes",
    jobSlug: "personal",
    phaseSlug: "notes",
    status: "queued",
  });
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("job-photo-cam");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      tx.objectStore("files").put({
        id: "file-outside",
        batchId: "batch-outside",
        kind: "photo",
        mimeType: "image/jpeg",
        blob: new Blob(["pic"], { type: "image/jpeg" }),
        status: "queued",
        progress: 0,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.getByTestId("open-queue").click();
  await expect(page.getByTestId("queue-screen")).toBeVisible();
  await expect(page.locator(".status-failed")).toHaveText("Failed", { timeout: 15000 });
  await expect(page.getByText("This folder is outside your Jobs folders. Pick a job again.")).toBeVisible();
  expect(drive.files.filter((file) => file.appProperties?.jobPhotoCamId)).toHaveLength(0);
});

test("rechecks a moved folder on Retry and never uploads outside the Jobs parent", async ({ page }) => {
  const drive = createFakeDrive();
  drive.denyWriteParents = ["phase-drywall"];
  await mockGoogle(page, drive);
  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await expect(page.getByTestId("shutter")).toBeEnabled({ timeout: 15000 });
  await page.getByTestId("shutter").click();
  await page.getByTestId("capture-done").click();
  await page.getByTestId("upload-batch").click();
  await expect(page.getByTestId("queue-screen")).toBeVisible();
  await expect(page.locator(".status-failed")).toHaveText("Failed", { timeout: 15000 });

  const drywall = drive.files.find((file) => file.id === "phase-drywall");
  if (!drywall) throw new Error("missing drywall folder");
  drywall.parents = ["personal"];
  drive.denyWriteParents = [];

  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText("This folder is outside your Jobs folders. Pick a job again.")).toBeVisible({
    timeout: 15000,
  });
  await expect(page.locator(".status-failed")).toHaveText("Failed");
  expect(drive.files.filter((file) => file.appProperties?.jobPhotoCamId)).toHaveLength(0);
});

function countDriveGets(page: import("@playwright/test").Page, folderId: string) {
  let count = 0;
  const onRequest = (request: import("@playwright/test").Request) => {
    if (request.url().includes(`/drive/v3/files/${folderId}`)) count += 1;
  };
  page.on("request", onRequest);
  return {
    get count() {
      return count;
    },
    stop() {
      page.off("request", onRequest);
    },
  };
}

test("does not recheck Recents on idle or while ten photos upload", async ({ page }) => {
  test.setTimeout(60000);
  let driveRequests = 0;
  page.on("request", (request) => {
    if (request.url().includes("googleapis.com")) driveRequests += 1;
  });
  await signInAndPickRoot(page);
  await writeStore(page, "kv", {
    key: "recents",
    value: [
      "phase-planning",
      "phase-framing",
      "phase-drywall",
      "phase-closing",
      "phase-prior",
      "photos-1",
      "photos-older",
      "photos-prior",
    ].map((folderId, index) => ({
      jobId: folderId === "phase-prior" || folderId === "photos-prior" ? "job-prior" : folderId === "photos-older" ? "job-older" : "job-1",
      jobName: folderId === "phase-prior" || folderId === "photos-prior" ? "88 Sample Ave" : folderId === "photos-older" ? "45 Sample Rd" : "123 Example St",
      folderId,
      folderName: folderId,
      folderPath: folderId,
      photosFolderId: "photos-1",
      usedAt: 8 - index,
    })),
  });
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("recent-phase-closing")).toBeVisible();

  const closingGets = countDriveGets(page, "phase-closing");
  const idleStart = driveRequests;
  await page.waitForTimeout(10000);
  expect(closingGets.count).toBe(0);
  expect(driveRequests - idleStart).toBe(0);

  await writeStore(page, "batches", {
    id: "batch-ten",
    createdAt: 1,
    note: "",
    jobId: "job-1",
    jobName: "123 Example St",
    folderId: "phase-drywall",
    folderName: "Drywall",
    folderPath: "Photos/10 Framing/Drywall",
    jobSlug: "123_example_st",
    phaseSlug: "framing_drywall",
    status: "queued",
  });
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("job-photo-cam");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("files", "readwrite");
      for (let index = 1; index <= 10; index += 1) {
        tx.objectStore("files").put({
          id: `file-ten-${index}`,
          batchId: "batch-ten",
          kind: "photo",
          mimeType: "image/jpeg",
          blob: new Blob(["pic"], { type: "image/jpeg" }),
          status: "queued",
          progress: 0,
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  const uploadStart = driveRequests;
  const closingBeforeUpload = closingGets.count;
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect
    .poll(async () => {
      return page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open("job-photo-cam");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const files = await new Promise<Array<{ status: string }>>((resolve, reject) => {
          const tx = db.transaction("files", "readonly");
          const req = tx.objectStore("files").getAll();
          req.onsuccess = () => resolve(req.result as Array<{ status: string }>);
          req.onerror = () => reject(req.error);
        });
        db.close();
        return files.filter((file) => file.status === "done").length;
      });
    }, { timeout: 30000 })
    .toBe(10);
  expect(closingGets.count - closingBeforeUpload).toBeLessThanOrEqual(1);
  expect(driveRequests - uploadStart).toBeLessThan(220);
  closingGets.stop();
});

test("asks before hiding a job that still has uploads waiting", async ({ page }) => {
  const drive = createFakeDrive();
  drive.denyWriteParents = ["phase-drywall"];
  await mockGoogle(page, drive);
  await signInAndPickRoot(page);
  await chooseDrywall(page);
  await expect(page.getByTestId("shutter")).toBeEnabled({ timeout: 15000 });
  await page.getByTestId("shutter").click();
  await page.getByTestId("capture-done").click();
  await page.getByTestId("upload-batch").click();
  await expect(page.getByTestId("queue-screen")).toBeVisible();
  await expect(page.locator(".status-failed")).toHaveText("Failed", { timeout: 15000 });
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.getByTestId("choose-job").click();
  page.once("dialog", (dialog) => {
    expect(dialog.message()).toContain("uploads waiting");
    void dialog.dismiss();
  });
  await page.getByTestId("hide-job-job-1").click();
  await expect(page.getByTestId("job-job-1")).toBeVisible();
});

test("locks the parent Jobs folder and lists jobs by year", async ({ page }) => {
  await signInAndPickRoot(page);
  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-screen")).toBeVisible();
  await expect(page.getByTestId("jobs-root-name")).toHaveText("Jobs");
  await expect(page.getByTestId("folder-link-input")).toHaveCount(0);
  await expect(page.getByTestId("browse-drive")).toHaveCount(0);
  await page.getByRole("button", { name: "Back" }).click();

  await page.getByTestId("choose-job").click();
  await expect(page.getByTestId("job-picker")).toBeVisible();
  await expect(page.getByTestId("year-group-year-2026")).toBeVisible();
  await expect(page.getByTestId("year-group-year-2025")).toBeVisible();
  const yearHeadings = page.locator(".year-group h2");
  await expect(yearHeadings).toHaveText(["2026 Properties", "2025 Properties"]);
  await expect(page.getByTestId("job-job-1")).toBeVisible();
  await expect(page.getByTestId("job-job-older")).toBeVisible();
  await expect(page.getByTestId("job-job-prior")).toBeVisible();
  await expect(page.getByTestId("job-job-nophotos")).toHaveCount(0);
  await expect(page.getByText("Archive")).toHaveCount(0);
  await expect(page.getByText("Personal")).toHaveCount(0);

  const jobNames = page.locator("[data-testid='year-group-year-2026'] .choice");
  await expect(jobNames.nth(0)).toContainText("123 Example St");
  await expect(jobNames.nth(1)).toContainText("45 Sample Rd");

  await page.getByTestId("year-chip-year-2025").click();
  await expect(page.getByTestId("job-job-prior")).toBeVisible();
  await expect(page.getByTestId("job-job-1")).toHaveCount(0);
  await page.getByTestId("year-chip-all").click();

  await page.getByTestId("hide-job-job-1").click();
  await expect(page.getByTestId("job-job-1")).toHaveCount(0);
  await page.getByTestId("show-hidden-jobs").click();
  await expect(page.getByTestId("hidden-jobs")).toBeVisible();
  await page.getByTestId("unhide-job-job-1").click();
  await expect(page.getByTestId("job-job-1")).toBeVisible();
});
