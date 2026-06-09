import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// In dev, Vite proxies /api and /ws to the FastAPI backend so the frontend
// uses same-origin relative URLs everywhere (no hardcoded host).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backend = env.VITE_BACKEND_URL || "http://localhost:8000";
  const frontendPort = Number(env.FRONTEND_PORT || 5173);
  return {
    plugins: [react()],
    server: {
      host: true,
      port: frontendPort,
      proxy: {
        "/api": { target: backend, changeOrigin: true },
        "/ws": { target: backend, ws: true, changeOrigin: true },
        "/health": { target: backend, changeOrigin: true },
      },
    },
    preview: { host: true, port: frontendPort },
  };
});
