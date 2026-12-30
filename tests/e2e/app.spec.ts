import { expect, test } from "@playwright/test";
import { createFakeDrive, mockGoogle } from "./mock-google";

async function signInAndPickRoot(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByTestId("signin-button").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.getByTestId("settings-button").click();
  await page.getByTestId("folder-link-input").fill("https://drive.google.com/drive/folders/jobs-root");
  await page.getByTestId("save-folder-link").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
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
