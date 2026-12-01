import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the API is proxied, so the admin web and API share one origin
// and the httpOnly refresh cookie just works.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/v1": "http://localhost:4000",
      "/health": "http://localhost:4000",
      "/socket.io": { target: "http://localhost:4000", ws: true },
    },
  },
});
