import { test, expect } from "@playwright/test"

/**
 * Thin E2E smoke — no real Meta OAuth.
 * Requires web app on PLAYWRIGHT_BASE_URL (default http://localhost:3000).
 *
 * Run: PLAYWRIGHT_WEB_SERVER=1 pnpm --filter @threadsage/web test:e2e
 * Or start `pnpm dev` then: pnpm --filter @threadsage/web test:e2e
 */
test.describe("auth smoke", () => {
  test("login page renders email/password form", async ({ page }) => {
    await page.goto("/login")
    await expect(page.getByText("ThreadSage").first()).toBeVisible()

    // Email input
    await expect(page.getByLabel("Email")).toBeVisible()

    // Password input
    await expect(page.getByLabel("Password")).toBeVisible()

    // Sign in button
    await expect(
      page.getByRole("button", { name: /Sign in/i }),
    ).toBeVisible()

    // Link to register
    await expect(
      page.getByRole("link", { name: /Create one/i }),
    ).toBeVisible()
  })

  test("register page renders", async ({ page }) => {
    await page.goto("/register")
    await expect(page.getByText("Create Account").first()).toBeVisible()

    // Email input
    await expect(page.getByLabel("Email")).toBeVisible()

    // Password input
    await expect(page.getByLabel("Password")).toBeVisible()

    // Name input
    await expect(page.getByLabel("Name (optional)")).toBeVisible()

    // Submit button
    await expect(
      page.getByRole("button", { name: /Create account/i }),
    ).toBeVisible()

    // Link to sign in
    await expect(
      page.getByRole("link", { name: /Sign in/i }),
    ).toBeVisible()
  })

  test("unauthenticated dashboard redirects to login", async ({ page }) => {
    await page.goto("/dashboard")
    await expect(page).toHaveURL(/\/login/)
  })

  test("unauthenticated content redirects to login", async ({ page }) => {
    await page.goto("/content")
    await expect(page).toHaveURL(/\/login/)
  })

  test("unauthenticated register is accessible", async ({ page }) => {
    await page.goto("/register")
    await expect(page).toHaveURL(/\/register/)
    await expect(page.getByText("Create Account").first()).toBeVisible()
  })
})
