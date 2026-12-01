import { defineConfig } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PREVIEW_PORT ?? 4173);
const previewURL = `http://127.0.0.1:${port}/FakeRO/`;
const deployedURL = process.env.PLAYWRIGHT_BASE_URL;

export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL: deployedURL ?? previewURL },
  webServer: deployedURL
    ? undefined
    : {
        command: `bun run preview --host 127.0.0.1 --port ${port} --strictPort`,
        url: previewURL,
      },
});
