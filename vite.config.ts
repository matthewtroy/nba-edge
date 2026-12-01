import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

const BROWSER_EXTERNALIZED =
  /has been externalized for browser compatibility|cannot be used in a browser environment/i;

function rejectBrowserExternalized(warning: { message?: string }): void {
  const text = warning.message ?? "";
  if (BROWSER_EXTERNALIZED.test(text)) {
    throw new Error(`Vite browser-compat externalize treated as error: ${text}`);
  }
}

export default defineConfig({
  base: "/nba-edge/",
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    port: 4180,
  },
  build: {
    rollupOptions: {
      onwarn(warning, defaultHandler) {
        rejectBrowserExternalized(warning);
        defaultHandler(warning);
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@lib": path.resolve(__dirname, "lib"),
    },
  },
});