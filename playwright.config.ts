import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    trace: "on-first-retry",
    launchOptions: {
      args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    },
  },
  projects: [
    {
      name: "desktop",
      testIgnore: /setup-missing-client\.spec\.ts|unlocked-fallback\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        baseURL: "http://127.0.0.1:4173",
        permissions: ["camera", "microphone"],
      },
    },
    {
      name: "phone",
      testIgnore: /setup-missing-client\.spec\.ts|unlocked-fallback\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        baseURL: "http://127.0.0.1:4173",
        permissions: ["camera", "microphone"],
      },
    },
    {
      name: "setup-desktop",
      testMatch: /setup-missing-client\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        baseURL: "http://127.0.0.1:4174",
      },
    },
    {
      name: "setup-phone",
      testMatch: /setup-missing-client\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        baseURL: "http://127.0.0.1:4174",
      },
    },
    {
      name: "unlocked-desktop",
      testMatch: /unlocked-fallback\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        baseURL: "http://127.0.0.1:4175",
        permissions: ["camera", "microphone"],
      },
    },
    {
      name: "unlocked-phone",
      testMatch: /unlocked-fallback\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        baseURL: "http://127.0.0.1:4175",
        permissions: ["camera", "microphone"],
      },
    },
  ],
  webServer: [
    {
      command:
        "node scripts/build-e2e.mjs main && npx vite preview --port 4173 --strictPort --host 127.0.0.1 --outDir dist-e2e --bypass-lock",
      url: "http://127.0.0.1:4173",
      reuseExistingServer: false,
      timeout: 180000,
    },
    {
      command:
        "node scripts/build-e2e.mjs setup && npx vite preview --port 4174 --strictPort --host 127.0.0.1 --outDir dist-setup --bypass-lock",
      url: "http://127.0.0.1:4174",
      reuseExistingServer: false,
      timeout: 180000,
    },
    {
      command:
        "node scripts/build-e2e.mjs unlocked && npx vite preview --port 4175 --strictPort --host 127.0.0.1 --outDir dist-unlocked --bypass-lock",
      url: "http://127.0.0.1:4175",
      reuseExistingServer: false,
      timeout: 180000,
    },
  ],
});
