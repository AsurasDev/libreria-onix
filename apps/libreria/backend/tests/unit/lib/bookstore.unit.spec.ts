import { acceptsBookstore, bookstoreForChannel, singleBookstore } from "../../../src/lib/bookstore"

const shared = {
  FILOSOFICA_SALES_CHANNEL_ID: "sc_books", FILOSOFICA_STOREFRONT_URL: "https://filosofica.example",
  SEGUNDAZO_SALES_CHANNEL_ID: "sc_used", SEGUNDAZO_STOREFRONT_URL: "https://segundazo.example",
  LITERARIA_STOREFRONT_URL: "https://literaria.example",
}

test("without BOOKSTORE_ID the backend stays shared and accepts every bookstore", () => {
  expect(singleBookstore({})).toBeUndefined()
  expect(singleBookstore({ BOOKSTORE_ID: "  " })).toBeUndefined()
  for (const id of ["literaria", "filosofica", "segundazo-libros"]) expect(acceptsBookstore(id, {})).toBe(true)
})

test("a dedicated backend accepts only its own bookstore and refuses unknown ids", () => {
  expect(singleBookstore({ BOOKSTORE_ID: "filosofica" })).toBe("filosofica")
  expect(acceptsBookstore("filosofica", { BOOKSTORE_ID: "filosofica" })).toBe(true)
  expect(acceptsBookstore("literaria", { BOOKSTORE_ID: "filosofica" })).toBe(false)
  expect(acceptsBookstore("segundazo-libros", { BOOKSTORE_ID: "filosofica" })).toBe(false)
  expect(() => singleBookstore({ BOOKSTORE_ID: "segundazo" })).toThrow("BOOKSTORE_ID desconocido")
})

test("the shared backend resolves each configured channel to its brand and storefront", () => {
  expect(bookstoreForChannel("sc_books", "sc_default", shared)).toEqual({ id: "filosofica", brand: "Filosófica", url: "https://filosofica.example" })
  expect(bookstoreForChannel("sc_used", "sc_default", shared)).toEqual({ id: "segundazo-libros", brand: "Segundazo Libros", url: "https://segundazo.example" })
  expect(bookstoreForChannel("sc_default", "sc_default", shared)).toEqual({ id: "literaria", brand: "Literaria", url: "https://literaria.example" })
  expect(bookstoreForChannel("other", "sc_default", shared)).toBeUndefined()
  // Without the default channel, unknown channels keep falling back to Literaria (arrival e-mails).
  expect(bookstoreForChannel("other", undefined, shared)?.id).toBe("literaria")
  // Channel ids only count when their variable is set.
  expect(bookstoreForChannel("", "sc_default", {})).toBeUndefined()
})

test("a dedicated backend serves only its default channel with its own storefront", () => {
  const env = { ...shared, BOOKSTORE_ID: "segundazo-libros", STOREFRONT_URL: "https://own.example" }
  expect(bookstoreForChannel("sc_default", "sc_default", env)).toEqual({ id: "segundazo-libros", brand: "Segundazo Libros", url: "https://own.example" })
  expect(bookstoreForChannel("sc_books", "sc_default", env)).toBeUndefined()
  expect(bookstoreForChannel("anything", undefined, env)?.url).toBe("https://own.example")
})
