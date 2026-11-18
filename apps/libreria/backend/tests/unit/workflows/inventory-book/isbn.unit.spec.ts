import {
  isValidIsbn13,
  requireIsbn13,
  shouldWriteCatalogSyncError,
} from "../../../../src/workflows/inventory-book/isbn"

const CATALOG_ISBNS = [
  "9797553066508",
  "9799514106193",
  "9794436873628",
  "9794873489222",
  "9790074582601",
]

describe("ISBN de inventario", () => {
  it.each(CATALOG_ISBNS)("acepta el ISBN-13 canónico %s", (isbn) => {
    expect(isValidIsbn13(isbn)).toBe(true)
    expect(requireIsbn13(isbn)).toBe(isbn)
  })

  it("rechaza ISBN con guiones, longitud o checksum inválidos", () => {
    expect(isValidIsbn13("979-7553066508")).toBe(false)
    expect(isValidIsbn13("9797553066509")).toBe(false)
    expect(() => requireIsbn13("9797553066509")).toThrow(/ISBN-13/)
  })

  it("no vuelve a escribir el mismo error y corta el bucle del evento updated", () => {
    const reason = "El SKU debe ser un ISBN-13 válido."
    expect(
      shouldWriteCatalogSyncError(
        { catalog_sync_status: "error", catalog_sync_error: reason },
        reason
      )
    ).toBe(false)
    expect(
      shouldWriteCatalogSyncError({ catalog_sync_status: "pending" }, reason)
    ).toBe(true)
    expect(
      shouldWriteCatalogSyncError(
        { catalog_sync_status: "error", catalog_sync_error: "otro" },
        reason
      )
    ).toBe(true)
  })
})
