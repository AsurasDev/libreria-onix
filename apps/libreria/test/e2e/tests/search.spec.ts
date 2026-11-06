import { test, expect } from "@playwright/test"
import { publishedBooks, requireBackend } from "./support"

test.describe("Search", () => {
  test("finds a published book by ISBN in the results page, with or without hyphens", async ({ page }) => {
    requireBackend()
    const book = (await publishedBooks()).find((candidate) => /^\d{13}$/.test(String(candidate.metadata?.isbn ?? "")))
    test.skip(!book, "no published book with an ISBN-13: ISBN search was not executed")
    const isbn = String(book!.metadata!.isbn)
    const hyphenated = `${isbn.slice(0, 3)}-${isbn.slice(3, 5)}-${isbn.slice(5, 8)}-${isbn.slice(8, 12)}-${isbn.slice(12)}`
    for (const query of [isbn, hyphenated]) {
      await page.goto(`/busqueda?q=${encodeURIComponent(query)}`)
      await expect(page.locator(".bus-books .book-row", { hasText: book!.title }).first()).toBeVisible({ timeout: 10000 })
    }
  })

  test("empty results never offer a retired bespoke-order action", async ({ page }) => {
    await page.goto("/busqueda?q=zzzxqj-sin-resultados")
    await expect(page.getByText("Sin coincidencias").first()).toBeVisible()
    await expect(page.getByText(/Encárganoslo/i)).toHaveCount(0)
    await expect(page.getByRole("link", { name: "Explorar catálogo" })).toHaveAttribute("href", "/coleccion/todos")
  })

  test("search dialog is an accessible modal that traps focus and returns it on Escape", async ({ page }) => {
    await page.goto("/")
    const opener = page.getByRole("button", { name: "Buscar" }).first()
    await opener.focus()
    await page.keyboard.press("Enter")

    const dialog = page.getByRole("dialog", { name: "Buscar en el catálogo" })
    await expect(dialog).toBeVisible()
    await expect(dialog).toHaveAttribute("aria-modal", "true")
    await expect(page.getByRole("textbox", { name: "Busca lo que quieras" })).toBeFocused()

    // Background is inert: it cannot be reached with the keyboard while the dialog is open.
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab")
      const inside = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))
      expect(inside, "focus escaped the modal").toBe(true)
    }
    expect(await page.locator("nav.nav").evaluate((el) => el.closest("[inert]") !== null || el.hasAttribute("inert"))).toBe(true)

    await page.keyboard.press("Escape")
    await expect(dialog).toHaveCount(0)
    await expect(opener).toBeFocused()
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("")
  })
})
