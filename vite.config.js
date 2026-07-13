import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Sigma's dev playground defaults to http://localhost:5173,
// so we pin the port to match what Sigma expects when you
// "Point to Development URL" on a plugin element.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    cors: true,
  },
});
