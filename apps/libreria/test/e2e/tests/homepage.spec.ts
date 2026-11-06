import { isbnFromBookSlug } from "../../../storefront/src/modules/literaria/lib/book-url"
import { test, expect } from "@playwright/test"
import { publishedBooks, requireBackend } from "./support"

test.describe("Homepage", () => {
  test("serves Colombia from clean URLs and redirects the legacy prefix", async ({ page }) => {
    await page.goto("/")
    await expect(page).toHaveURL(/\/$/)
    expect(new URL(page.url()).pathname).toBe("/")

    // Old bookmarks with the regional prefix keep working and land on the clean URL.
    await page.goto("/co")
    expect(new URL(page.url()).pathname).toBe("/")
    await page.goto("/co/autor")
    expect(new URL(page.url()).pathname).toBe("/autor")
  })

  test("renders the editorial hero", async ({ page }) => {
    await page.goto("/")
    const heroTitle = page.locator(".hero__title")
    await expect(heroTitle).toBeVisible({ timeout: 10000 })
    await expect(heroTitle).toContainText("Literaria")
  })

  test("lists only published books from the real catalog (no static fallback)", async ({ page }) => {
    requireBackend()
    const published = await publishedBooks()
    expect(published.length, "the store must have published books").toBeGreaterThan(0)
    const handles = new Set(published.map((book) => book.handle))

    await page.goto("/")
    const rows = page.locator(".catalog .book-row")
    await expect(rows.first()).toBeVisible({ timeout: 10000 })
    const hrefs = await rows.evaluateAll((els) => els.map((el) => el.getAttribute("href")))
    expect(hrefs.length).toBeGreaterThan(0)
    for (const href of hrefs) {
      expect(href).toMatch(/^\/producto\//)
      expect(handles.has(isbnFromBookSlug(href!.replace("/producto/", "")) ?? href!.replace("/producto/", "")), `${href} is not a published book`).toBe(true)
    }
  })

  test("full catalog link and collection anchor resolve", async ({ page }) => {
    await page.goto("/")
    await expect(page.locator("#colecciones")).toHaveCount(1)
    await page.getByRole("link", { name: /Ver el catálogo completo/ }).first().click()
    await expect(page).toHaveURL(/\/coleccion\/todos$/)
    await expect(page.locator(".page-coleccion")).toBeVisible()
  })

  test("does not show a newsletter form that saves nothing", async ({ page }) => {
    await page.goto("/")
    await expect(page.locator("form.newsletter__form")).toHaveCount(0)
    await expect(page.getByText("Gracias por unirte")).toHaveCount(0)
  })

  test("footer offers no destination-less help or social options", async ({ page }) => {
    await page.goto("/")
    const footer = page.locator("footer.footer")
    for (const label of ["Envíos y devoluciones", "Preguntas frecuentes", "Contacto", "Instagram", "YouTube", "RSS"]) {
      await expect(footer.getByText(label, { exact: true })).toHaveCount(0)
    }
  })

  test("page title is set without a duplicated brand", async ({ page }) => {
    await page.goto("/")
    await expect(page).toHaveTitle(/.+/, { timeout: 10000 })
    expect(await page.title()).not.toMatch(/Literaria.*Literaria\s*$/)
  })
})
