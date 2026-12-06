import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Served by Flask at /; `npm run dev` proxies the API to `python -m artstudio` on :8000.
export default defineConfig({
  base: "/",
  plugins: [react()],
  build: {
    outDir: "../src/artstudio/static/app",
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    host: true,
    proxy: { "/api": "http://127.0.0.1:8000" },
  },
});
