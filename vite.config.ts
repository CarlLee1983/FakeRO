import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "/FakeRO/",
  test: {
    include: ["src/**/*.test.ts"],
  },
});
