import { defineConfig } from "vitest/config";

// Test runner config (kept separate from vite.config.ts so the app build is untouched).
export default defineConfig({ test: { include: ["tests/**/*.test.ts"], testTimeout: 60000, hookTimeout: 60000 } });
