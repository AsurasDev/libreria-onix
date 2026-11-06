import { test, expect } from "@playwright/test"

// Authors come from the real Medusa author categories; there is no static fallback.
test.describe("Autores page", () => {
  test("renders the author grid from live data at the clean /autor URL", async ({ page }) => {
    await page.goto("/autor")
    await expect(page.locator(".page-autores")).toBeVisible({ timeout: 10000 })
    await expect(page).toHaveTitle("Autores · Literaria")

    const cards = page.locator(".profile-other__cell")
    expect(await cards.count(), "the store must expose author categories").toBeGreaterThan(0)
    const hrefs = await cards.evaluateAll((els) => els.map((el) => el.getAttribute("href")))
    for (const href of hrefs) expect(href).toMatch(/^\/autor\/[^/]+$/)
  })

  test("author cards show a name", async ({ page }) => {
    await page.goto("/autor")
    const firstName = page.locator(".profile-other__cell-name").first()
    await expect(firstName).toBeVisible({ timeout: 10000 })
    expect((await firstName.textContent())?.trim().length).toBeGreaterThan(0)
  })
})
