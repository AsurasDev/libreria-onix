import { test, expect } from "@playwright/test"
import { expectNoHorizontalOverflow } from "./support"

test.describe("Navigation, redirects and error pages", () => {
  test("/store redirects to the full catalog", async ({ page }) => {
    const response = await page.goto("/store")
    expect(new URL(page.url()).pathname).toBe("/coleccion/todos")
    expect(response?.status()).toBe(200)
    await expect(page.locator(".page-coleccion")).toBeVisible()
  })

  test("/cart redirects to the bag", async ({ page }) => {
    await page.goto("/cart")
    expect(new URL(page.url()).pathname).toBe("/bolsa")
  })

  test("legacy regional store/cart URLs reach the editorial screens in one step", async ({ request }) => {
    const store = await request.get("/co/store?page=2", { maxRedirects: 0 })
    expect(store.status()).toBe(308)
    expect(new URL(store.headers()["location"]).pathname).toBe("/coleccion/todos")
    const cart = await request.get("/co/cart", { maxRedirects: 0 })
    expect(cart.status()).toBe(308)
    expect(new URL(cart.headers()["location"]).pathname).toBe("/bolsa")
  })

  test("known collections without books show an empty state, not a 404", async ({ page }) => {
    const response = await page.goto("/coleccion/teatro")
    // Either the collection has published books or it shows its empty state; never a 404.
    expect(response?.status()).toBe(200)
    await expect(page.locator(".page-coleccion")).toBeVisible()
  })

  test("unknown collections return a branded Spanish 404", async ({ page }) => {
    const response = await page.goto("/coleccion/no-existe-qa")
    expect(response?.status()).toBe(404)
    await expect(page.getByRole("heading", { name: /Página no encontrada/ })).toBeVisible()
    await expect(page.getByRole("link", { name: "Ver el catálogo" })).toBeVisible()
    await expect(page.getByRole("link", { name: "Buscar un libro" })).toBeVisible()
    await expect(page).toHaveTitle("Página no encontrada · Literaria")
  })

  test("unmatched URLs return the same 404, not HTTP 200", async ({ page }) => {
    const response = await page.goto("/qa-pagina-inexistente")
    expect(response?.status()).toBe(404)
    await expect(page).toHaveTitle("Página no encontrada · Literaria")
    await expect(page.getByRole("link", { name: "Buscar un libro" })).toBeVisible()
  })

  test.describe("mobile 390px", () => {
    test.use({ viewport: { width: 390, height: 844 } })

    test("keeps Autores and Editoriales reachable by keyboard without horizontal overflow", async ({ page }) => {
      await page.goto("/")
      await expectNoHorizontalOverflow(page)

      const menu = page.getByRole("button", { name: "Menú" })
      await expect(menu).toHaveAttribute("aria-expanded", "false")
      await menu.focus()
      await page.keyboard.press("Enter")
      await expect(page.getByRole("button", { name: "Cerrar" })).toHaveAttribute("aria-expanded", "true")
      await expect(page.getByRole("link", { name: "Autores", exact: true }).first()).toBeVisible()
      await expect(page.getByRole("link", { name: "Editoriales", exact: true }).first()).toBeVisible()
      await expectNoHorizontalOverflow(page)

      await page.keyboard.press("Escape")
      await expect(page.getByRole("button", { name: "Menú" })).toHaveAttribute("aria-expanded", "false")
    })
  })
})
