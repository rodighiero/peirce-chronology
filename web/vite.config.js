import { defineConfig } from "vite";

// Relative base so the built dist/ works from any static host or subfolder.
export default defineConfig({
  base: "./",
  server: { host: "127.0.0.1", port: 8000, strictPort: true },
  preview: { host: "127.0.0.1", port: 8000, strictPort: true },
});
