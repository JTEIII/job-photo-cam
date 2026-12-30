import { expect, test } from "@playwright/test";
import { createFakeDrive, mockGoogle } from "./mock-google";

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(["camera", "microphone"]);
  await mockGoogle(page, createFakeDrive());
});

test("keeps the fallback picker when the Jobs parent ID is unset", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("signin-button").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("home-jobs-root")).toHaveText("Not chosen yet");
  await expect(page.getByTestId("choose-job")).toBeDisabled();

  await page.getByTestId("settings-button").click();
  await expect(page.getByTestId("settings-screen")).toBeVisible();
  await expect(page.getByTestId("folder-link-input")).toBeVisible();
  await expect(page.getByTestId("browse-drive")).toBeVisible();
  await page.getByTestId("browse-drive").click();
  await page.getByTestId("browse-folder-jobs-root").click();
  await page.getByTestId("use-current-folder").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("home-jobs-root")).toHaveText("Jobs");
  await expect(page.getByTestId("choose-job")).toBeEnabled();

  await page.getByTestId("choose-job").click();
  await expect(page.getByTestId("job-job-1")).toBeVisible();
  await expect(page.getByTestId("year-group-year-2026")).toBeVisible();
});
