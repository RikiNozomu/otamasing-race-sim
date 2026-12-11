import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// base "./" keeps every asset path relative, so the build works under
// https://<user>.github.io/otamasing-race-sim/ without knowing the repo name.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  build: { assetsInlineLimit: 0 },
  // the shared package is TypeScript source with asset imports: Vite compiles it like the app's own files
  optimizeDeps: { exclude: ["@talkmazing/broadcast-shared"] },
  test: { include: ["tests/unit/**/*.test.ts"], environment: "node", server: { deps: { inline: ["@talkmazing/broadcast-shared"] } } },
});
