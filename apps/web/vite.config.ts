import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// A Vercel build that can't find the server would ship a site whose every call 404s.
if (process.env.VERCEL && !process.env.VITE_API_URL && !process.env.VITE_API_POINTER) {
  throw new Error("Set VITE_API_URL (the Colony server's origin) or VITE_API_POINTER (see docs/deploy.md).");
}

export default defineConfig({
  plugins: [react()],
  define: { global: "globalThis" },
  resolve: {
    alias: {
      "@sdk": fileURLToPath(new URL("../../packages/sdk/src", import.meta.url)),
      buffer: "buffer/",
    },
  },
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://localhost:8787", changeOrigin: true } },
  },
  preview: {
    port: 4173,
    proxy: { "/api": { target: "http://localhost:8787", changeOrigin: true } },
  },
});
