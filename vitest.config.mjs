import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // PDF tests embed full Unicode fonts and can exceed the 5s default on slower or busy machines.
    testTimeout: 30000,
    // The existing suite covers facility workflows; closed-state tests stub this off.
    env: { NEXT_PUBLIC_FEATURE_FACILITY_SERVICES: "true" },
  },
  resolve: { alias: { "@": path.resolve(process.cwd(), "src") } },
});
