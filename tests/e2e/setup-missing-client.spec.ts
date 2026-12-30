import { expect, test } from "@playwright/test";

test("shows a friendly setup screen when the Google Client ID is missing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-screen")).toBeVisible();
  await expect(page.getByText("Google Drive is not connected yet")).toBeVisible();
  await page.getByRole("button", { name: "Show setup steps" }).click();
  await expect(page.getByTestId("help-screen")).toBeVisible();
});
