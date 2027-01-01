import { defineConfig } from "@playwright/test";

// Starts its own database, API and live-update server on free ports (see e2e/stack.ts).
// Needs Docker and PHP. Never touches the real site.
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/stack.ts",
  workers: 4,
  fullyParallel: true,
  timeout: 60_000,
  expect: { timeout: 8_000 },
  reporter: "list",
  use: {
    actionTimeout: 8_000,
    channel: "chromium", // The full browser: fullscreen, sound and video work like for people.
    locale: "lv",
    screenshot: "only-on-failure",
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
});
