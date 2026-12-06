import { defineConfig, devices } from "@playwright/test";
import os from "os";
import path from "path";

// WebKit: the installed WebKit build (ms-playwright/webkit-2370) runs with this Playwright version; most Saudi
// customers use iPhone, so every check also runs in WebKit with iPhone 15 emulation (WEBKIT_PATH overrides the path).
const WEBKIT = process.env.WEBKIT_PATH || path.join(process.env.LOCALAPPDATA || os.homedir(), "ms-playwright", "webkit-2370", "Playwright.exe");
// Chromium-based projects use the installed Google Chrome (`channel: "chrome"`). E2E_CHANNEL=chromium runs them on
// Playwright's own Chromium build instead — the only option on a Linux arm64 box such as the production server, where
// the suite runs next to the database (round 9, app/docs/DEPLOY.md).
const CHROME: "chrome" | undefined = process.env.E2E_CHANNEL === "chromium" ? undefined : "chrome";

// End-to-end tests against the already-running dev server (`npm run dev`); no webServer is started here.
// Run: npx playwright test tests/e2e/<file> --trace off
export default defineConfig({
  testDir: "./tests/e2e",
  // keep artifacts outside the app folder: Tailwind scans the project for class names
  outputDir: path.join(os.tmpdir(), "silah-playwright"),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    // E2E_BASE_URL points the suite at another server (e.g. a second dev server on :3100)
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    channel: CHROME,
    locale: "ar-SA",
    timezoneId: "Asia/Riyadh",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "iphone", use: { ...devices["iPhone 13"], defaultBrowserType: "chromium", channel: CHROME, viewport: { width: 375, height: 812 } } },
    // real engines: Safari (WebKit) on iPhone 15, Chrome on Pixel 7
    { name: "iphone15-webkit", use: { ...devices["iPhone 15"], browserName: "webkit", channel: undefined, launchOptions: { executablePath: WEBKIT } } },
    { name: "pixel7", use: { ...devices["Pixel 7"], browserName: "chromium", channel: CHROME } },
  ],
});
