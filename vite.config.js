import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  base: "./",
  publicDir: "../public",
  build: {
    outDir: "../docs",
    emptyOutDir: true,
    target: "es2022",
  },
});
