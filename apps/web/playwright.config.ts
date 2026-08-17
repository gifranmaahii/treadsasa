import { defineConfig, devices } from "@playwright/test"

const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000"

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Start Next only (no API) when PLAYWRIGHT_WEB_SERVER=1
  webServer: process.env.PLAYWRIGHT_WEB_SERVER
    ? {
        command: "pnpm exec next dev --port 3000",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: {
          ...process.env,
          NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET || "e2e-secret",
          AUTH_SECRET: process.env.AUTH_SECRET || "e2e-secret",
          NEXTAUTH_URL: baseURL,
        },
      }
    : undefined,
})

