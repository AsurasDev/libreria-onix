import { test, expect } from "@playwright/test"

// The author is taken from the live list, never from a hard-coded (static) slug.
test.describe("Author detail page", () => {
  test("opens from the author list and shows the same name", async ({ page }) => {
    await page.goto("/autor")
    const firstCard = page.locator(".profile-other__cell").first()
    await expect(firstCard).toBeVisible({ timeout: 10000 })
    const name = (await firstCard.locator(".profile-other__cell-name").textContent())?.trim() ?? ""
    expect(name.length).toBeGreaterThan(0)
    await firstCard.click()

    await page.waitForURL(/\/autor\/.+/)
    expect(new URL(page.url()).pathname).toMatch(/^\/autor\/[^/]+$/)
    await expect(page.locator(".page-autor")).toBeVisible({ timeout: 10000 })
    await expect(page.locator(".profile-hero__body h1")).toContainText(name)
  })

  test("shows the books section for a real author", async ({ page }) => {
    await page.goto("/autor")
    await page.locator(".profile-other__cell").first().click()
    await page.waitForURL(/\/autor\/.+/)
    await expect(page.locator(".profile-books")).toBeVisible({ timeout: 10000 })
  })

  test("an unknown author is a real 404, not an invented profile", async ({ page }) => {
    const response = await page.goto("/autor/autor-que-no-existe-qa")
    expect(response?.status()).toBe(404)
    await expect(page.getByRole("heading", { name: /Página no encontrada/ })).toBeVisible()
  })
})
