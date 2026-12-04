import { defineConfig } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PREVIEW_PORT ?? 4173);
const previewURL = `http://127.0.0.1:${port}/FakeRO/`;
const deployedURL = process.env.PLAYWRIGHT_BASE_URL;
const milestoneFiveMatrix = process.env.PLAYWRIGHT_M5_MATRIX === "1";
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: isCI ? 1 : undefined,
  reporter: isCI ? [["github"], ["list"]] : "list",
  use: {
    baseURL: deployedURL ?? previewURL,
    trace: "on-first-retry",
  },
  projects: milestoneFiveMatrix
    ? [
        {
          name: "desktop-960",
          use: {
            viewport: { width: 960, height: 540 },
            deviceScaleFactor: 1,
            isMobile: false,
            hasTouch: false,
          },
        },
        {
          name: "touch-844",
          use: {
            viewport: { width: 844, height: 390 },
            deviceScaleFactor: 1,
            isMobile: true,
            hasTouch: true,
          },
        },
      ]
    : undefined,
  webServer: deployedURL
    ? undefined
    : {
        command: `bun run preview --host 127.0.0.1 --port ${port} --strictPort`,
        url: previewURL,
      },
});
