import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

/**
 * Long-lived vendor chunks. Route components are already split by the dynamic
 * imports in `client/src/App.tsx`; grouping the shared libraries separately
 * keeps those chunks small and lets browsers keep the vendor files cached
 * across deploys (their filenames only change when the library changes).
 */
function manualChunks(id: string): string | undefined {
  const normalized = id.replace(/\\/g, "/");
  if (!normalized.includes("/node_modules/")) return undefined;

  if (/(^|\/)node_modules\/(react|react-dom|scheduler)\//.test(normalized)) return "vendor-react";
  if (normalized.includes("/node_modules/@radix-ui/")) return "vendor-radix";
  if (normalized.includes("/node_modules/@tanstack/")) return "vendor-query";
  if (normalized.includes("/node_modules/lucide-react/")) return "vendor-icons";
  if (normalized.includes("/node_modules/date-fns/")) return "vendor-date";
  // Charts (recharts + d3) are intentionally NOT forced into a named chunk.
  // Both chart routes are lazy, so Rollup keeps them behind those dynamic
  // imports. Forcing them into a manual chunk made its shared CommonJS helper
  // a static dependency of the entry, which pulled the whole ~420 kB chart
  // bundle into the initial load.
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
