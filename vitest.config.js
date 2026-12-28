import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["./test/setup.mjs"],
    testTimeout: 30000,
  },
});
