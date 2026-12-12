import type { AkeneoBook, DirectusBookParties } from "../../../../src/workflows/inventory-book/types"
import {
  determineCatalogStatus,
  fetchAkeneoBook,
  fetchDirectusBookParties,
  isDirectusAssetUrl,
  mapAkeneoProduct,
  mapDirectusBook,
} from "../../../../src/workflows/inventory-book/sources"
import { authorCategoryData, publisherCategoryData } from "../../../../src/workflows/inventory-book/party-category-data"

describe("proyección de fuentes del catálogo", () => {
  beforeEach(() => {
    process.env.DIRECTUS_URL = "http://directus:8055"
    process.env.DIRECTUS_PUBLIC_URL = "https://assets.example.test"
  })

  it("toma portada y metadatos de Akeneo, pero ignora fotos de autor/editorial", () => {
    const book = mapAkeneoProduct({
      identifier: "9797553066508",
      enabled: true,
      values: {
        onix_title: [{ data: "Atlas de la lluvia quieta" }],
        onix_cover_url: [{ data: "https://assets.example.test/assets/file-cover" }],
        onix_page_count: [{ data: "224" }],
        onix_price: [{ data: [{ amount: "14.90", currency: "EUR" }] }],
        onix_author_photo_url: [{ data: "https://wrong.example/author.jpg" }],
        onix_publisher_logo_url: [{ data: "https://wrong.example/logo.svg" }],
      },
    })

    expect(book.title).toBe("Atlas de la lluvia quieta")
    expect(book.cover).toEqual({
      url: "https://assets.example.test/assets/file-cover",
      source: "akeneo",
    })
    expect(book.pageCount).toBe(224)
    expect(book.pvpEur).toBe(14.9)
    expect(book).not.toHaveProperty("author")
    expect(book).not.toHaveProperty("publisher")
  })

  it("interpreta números, métricas, listas y derivados con la forma real de Akeneo", () => {
    const book = mapAkeneoProduct({
      identifier: "9797553066508",
      values: {
        onix_title: [{ data: "Atlas" }],
        onix_page_count: [{ data: 288 }],
        onix_product_form: [{ data: "BA" }],
        onix_publication_date: [{ data: "2026-08-19T00:00:00+00:00" }],
        onix_language: [{ data: ["spa"] }],
        onix_sales_territory: [{ data: ["co"] }],
        onix_thema: [{ data: ["FBA", "FQ"] }],
        onix_weight: [{ data: { amount: "410", unit: "GRAM" } }],
        onix_height: [{ data: { amount: "230", unit: "MILLIMETER" } }],
        onix_width: [{ data: { amount: "150", unit: "MILLIMETER" } }],
        onix_edition_number: [{ data: 1 }],
      },
    })

    expect(book).toEqual(expect.objectContaining({
      pageCount: 288,
      productForm: "BA",
      format: "Libro impreso",
      publicationDate: "2026-08-19",
      year: 2026,
      language: "Español",
      country: "CO",
      salesTerritory: ["CO"],
      subjects: ["FBA", "FQ"],
      genre: "Ficción",
      collectionSlug: "ficcion",
      weight: 410,
      height: 230,
      width: 150,
      editionNumber: 1,
    }))
  })

  it("construye fotos y logos desde archivos Directus/MinIO", () => {
    const parties = mapDirectusBook({
      id: "book-1",
      contributors: [
        {
          role_code: "A01",
          is_primary: true,
          biography: "Biografía",
          contributor_id: {
            id: "author-1",
            display_name: "Vera Cárdenas",
            image_file: "file-author",
          },
        },
      ],
      organizations: [
        {
          publishing_role: "01",
          organization_id: {
            id: "publisher-1",
            name: "Taller Norte",
            logo_file: { id: "file-logo" },
          },
        },
      ],
      supporting_resources: [
        {
          content_type: "01",
          resource_mode: "03",
          file_id: { id: "file-cover", type: "image/jpeg" },
        },
      ],
    })

    expect(parties?.author.image).toEqual({
      url: "https://assets.example.test/assets/file-author",
      source: "directus",
      fileId: "file-author",
    })
    expect(parties?.publisher.logo).toEqual({
      url: "https://assets.example.test/assets/file-logo",
      source: "directus",
      fileId: "file-logo",
    })
    expect(parties?.assets).toEqual([
      {
        url: "https://assets.example.test/assets/file-cover",
        source: "directus",
        fileId: "file-cover",
        contentType: "01",
        resourceMode: "03",
        mimeType: "image/jpeg",
      },
    ])

    const authorData = authorCategoryData(parties!.author, "parent-authors")
    const publisherData = publisherCategoryData(
      parties!.publisher,
      "parent-publishers"
    )
    expect(authorData.metadata.image).toBe(
      "https://assets.example.test/assets/file-author"
    )
    expect(authorData).not.toHaveProperty("thumbnail")
    expect(publisherData.metadata.logo).toBe(
      "https://assets.example.test/assets/file-logo"
    )
  })

  it("no confunde supporting_resources legacy con foto o logo", () => {
    const parties = mapDirectusBook({
      id: "book-legacy",
      contributors: [
        {
          role_code: "A01",
          contributor_id: { id: "author-1", display_name: "Autora" },
        },
      ],
      organizations: [
        {
          publishing_role: "01",
          organization_id: { id: "publisher-1", name: "Editorial" },
        },
      ],
      supporting_resources: [
        { content_type: "04", file_id: "not-an-author-image" },
        { content_type: "09", file_id: "not-a-publisher-logo" },
      ],
    })

    expect(parties?.author.image).toBeUndefined()
    expect(parties?.publisher.logo).toBeUndefined()
  })

  it("mantiene el libro completo a la espera mientras todavía no exista COP", () => {
    const akeneo = mapAkeneoProduct({
      identifier: "9797553066508",
      values: {
        onix_title: [{ data: "Atlas" }],
        onix_subtitle: [{ data: "Crónicas de lluvia" }],
        onix_description: [{ data: "Descripción completa" }],
        onix_thema: [{ data: ["FBA"] }],
        onix_cover_url: [{ data: "https://assets.example.test/assets/cover-file" }],
        onix_price: [{ data: [{ amount: "14.90", currency: "EUR" }] }],
      },
    })
    const directus = mapDirectusBook({
      id: "book-1",
      contributors: [
        {
          role_code: "A01",
          contributor_id: {
            id: "a1",
            display_name: "Autora",
            image_file: { id: "author-file", type: "image/jpeg" },
          },
        },
      ],
      organizations: [
        {
          publishing_role: "01",
          organization_id: {
            id: "p1",
            name: "Editorial",
            logo_file: { id: "publisher-file", type: "image/svg+xml" },
          },
        },
      ],
      supporting_resources: [
        {
          content_type: "01",
          resource_mode: "03",
          file_id: { id: "cover-file", type: "image/jpeg" },
        },
        {
          content_type: "04",
          resource_mode: "03",
          file_id: { id: "author-file", type: "image/jpeg" },
        },
        {
          content_type: "09",
          resource_mode: "03",
          file_id: { id: "publisher-file", type: "image/svg+xml" },
        },
        {
          content_type: "15",
          resource_mode: "04",
          file_id: { id: "sample-file", type: "application/pdf" },
        },
      ],
    })

    expect(determineCatalogStatus({ akeneo, directus, hasCopPrice: false })).toBe(
      "awaiting_price"
    )
    expect(determineCatalogStatus({ akeneo, directus, hasCopPrice: true })).toBe("ready")
    expect(determineCatalogStatus({ akeneo: null, directus, hasCopPrice: true })).toBe(
      "awaiting_sources"
    )
    expect(akeneo.pvpEur).toBe(14.9)
  })

  it("rechaza portadas externas, modos incorrectos y archivos duplicados", () => {
    const external = mapAkeneoProduct({
      identifier: "9797553066508",
      values: {
        onix_title: [{ data: "Atlas" }],
        onix_cover_url: [{ data: "https://storefront.example/e2e/atlas.jpg" }],
      },
    })
    expect(external.cover).toBeUndefined()

    const akeneo = mapAkeneoProduct({
      identifier: "9797553066508",
      values: {
        onix_title: [{ data: "Atlas" }],
        onix_subtitle: [{ data: "Crónicas" }],
        onix_description: [{ data: "Descripción" }],
        onix_thema: [{ data: ["FBA"] }],
        onix_cover_url: [{ data: "https://assets.example.test/assets/shared" }],
      },
    })
    const directus = mapDirectusBook({
      id: "book-duplicate",
      contributors: [
        {
          role_code: "A01",
          contributor_id: {
            id: "a1",
            display_name: "Autora",
            image_file: { id: "shared", type: "image/jpeg" },
          },
        },
      ],
      organizations: [
        {
          publishing_role: "01",
          organization_id: {
            id: "p1",
            name: "Editorial",
            logo_file: { id: "shared", type: "image/svg+xml" },
          },
        },
      ],
      supporting_resources: [
        {
          content_type: "01",
          resource_mode: "03",
          file_id: { id: "shared", type: "image/jpeg" },
        },
        {
          content_type: "04",
          resource_mode: "02",
          file_id: { id: "shared", type: "image/jpeg" },
        },
        {
          content_type: "09",
          resource_mode: "03",
          file_id: { id: "shared", type: "image/svg+xml" },
        },
        {
          content_type: "15",
          resource_mode: "04",
          file_id: { id: "shared", type: "text/plain" },
        },
      ],
    })
    expect(determineCatalogStatus({ akeneo, directus, hasCopPrice: true })).toBe(
      "awaiting_sources"
    )
  })
})

describe("publisher extraction publication gate", () => {
  it("blocks incomplete extraction and stale Akeneo metadata without requiring optional assets", () => {
    process.env.DIRECTUS_PUBLIC_URL = "https://assets.example.test"
    const akeneo = { isbn: "9788433980830", title: "Las gratitudes", enabled: true,
      description: "Sinopsis", pageCount: 176, productForm: "BC", publicationDate: "2021-02-10",
      cover: { url: "https://assets.example.test/assets/cover" } } as unknown as AkeneoBook
    const directus = { bookId: "book", title: "Las gratitudes", pageCount: 176, productForm: "BC",
      enrichmentStatus: "completed", author: { name: "Delphine" }, publisher: { name: "Anagrama" },
      assets: [{ url: akeneo.cover!.url, contentType: "01", resourceMode: "03", mimeType: "image/jpeg" }] } as unknown as DirectusBookParties
    const check = (a = akeneo, d = directus, price = true) => determineCatalogStatus({ akeneo: a, directus: d, hasCopPrice: price, requirePublisherEnrichment: true })
    expect(check()).toBe("ready")
    expect(check(akeneo, directus, false)).toBe("awaiting_price")
    for (const status of ["pending", "processing", "error", "interrupted"]) expect(check(akeneo, { ...directus, enrichmentStatus: status })).toBe("awaiting_sources")
    expect(check({ ...akeneo, enabled: false })).toBe("awaiting_sources")
    expect(check({ ...akeneo, title: "Título anterior" })).toBe("awaiting_sources")
    expect(check({ ...akeneo, description: "<p> </p>" })).toBe("awaiting_sources")
    expect(check({ ...akeneo, pageCount: undefined })).toBe("awaiting_sources")
  })
})

describe("source transports fail closed and map authoritative responses", () => {
  const response = (status: number, body: unknown) => ({
    status, ok: status >= 200 && status < 300, json: jest.fn().mockResolvedValue(body),
  }) as unknown as Response

  beforeEach(() => {
    process.env.AKENEO_BASE_URL = "https://akeneo.test/"
    process.env.AKENEO_CLIENT_ID = "client"
    process.env.AKENEO_CLIENT_SECRET = "secret"
    process.env.AKENEO_USERNAME = "user"
    process.env.AKENEO_PASSWORD = "password"
    process.env.DIRECTUS_URL = "https://directus.test/"
    process.env.DIRECTUS_PUBLIC_URL = "https://directus.test/"
    process.env.DIRECTUS_TOKEN = "token"
  })

  afterEach(() => {
    for (const key of ["AKENEO_BASE_URL", "AKENEO_CLIENT_ID", "AKENEO_CLIENT_SECRET", "AKENEO_USERNAME",
      "AKENEO_PASSWORD", "DIRECTUS_URL", "DIRECTUS_PUBLIC_URL", "DIRECTUS_TOKEN"]) delete process.env[key]
  })

  it("reads Akeneo with OAuth and distinguishes missing products from transport failures", async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(response(200, { access_token: "access" }))
      .mockResolvedValueOnce(response(200, { identifier: "9788433980830", values: { onix_title: [{ data: "Book" }] } }))
    await expect(fetchAkeneoBook("9788433980830", fetchImpl as never)).resolves.toEqual(expect.objectContaining({ title: "Book" }))
    expect(fetchImpl).toHaveBeenNthCalledWith(1, "https://akeneo.test/api/oauth/v1/token", expect.objectContaining({
      method: "POST", headers: expect.objectContaining({ authorization: expect.stringMatching(/^Basic /) }),
    }))
    expect(fetchImpl).toHaveBeenNthCalledWith(2, expect.stringContaining("/products/9788433980830"),
      { headers: { authorization: "Bearer access" } })

    fetchImpl.mockReset().mockResolvedValueOnce(response(200, { access_token: "access" })).mockResolvedValueOnce(response(404, {}))
    await expect(fetchAkeneoBook("missing", fetchImpl as never)).resolves.toBeNull()
    fetchImpl.mockReset().mockResolvedValueOnce(response(401, {}))
    await expect(fetchAkeneoBook("book", fetchImpl as never)).rejects.toThrow("OAuth respondió HTTP 401")
    fetchImpl.mockReset().mockResolvedValueOnce(response(200, {}))
    await expect(fetchAkeneoBook("book", fetchImpl as never)).rejects.toThrow("access_token")
    fetchImpl.mockReset().mockResolvedValueOnce(response(200, { access_token: "access" })).mockResolvedValueOnce(response(500, {}))
    await expect(fetchAkeneoBook("book", fetchImpl as never)).rejects.toThrow("producto respondió HTTP 500")
    delete process.env.AKENEO_CLIENT_SECRET
    await expect(fetchAkeneoBook("book", fetchImpl as never)).rejects.toThrow("credenciales")
    delete process.env.AKENEO_BASE_URL
    await expect(fetchAkeneoBook("book", fetchImpl as never)).rejects.toThrow("AKENEO_BASE_URL")
  })

  it("reads Directus parties and publisher enrichment using only same-origin asset URLs", async () => {
    const resource = { id: "book", contributors: [{ role_code: "A01", contributor_id: { id: "a", display_name: "Author" } }],
      organizations: [{ publishing_role: "01", organization_id: { id: "p", name: "Publisher" } }], supporting_resources: [] }
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(response(200, { data: [resource] }))
      .mockResolvedValueOnce(response(200, { data: [{ book_id: "book", extraction_status: "completed" }] }))
    await expect(fetchDirectusBookParties("9788433980830", fetchImpl as never, true)).resolves.toEqual(expect.objectContaining({
      bookId: "book", enrichmentStatus: "completed",
    }))
    expect(fetchImpl.mock.calls[0][0]).toContain("filter%5Bisbn13%5D%5B_eq%5D=9788433980830")
    expect(fetchImpl.mock.calls[1][0]).toContain("pending_books")
    expect(isDirectusAssetUrl("https://directus.test/assets/file")).toBe(true)
    expect(isDirectusAssetUrl("https://other.test/assets/file")).toBe(false)
    expect(isDirectusAssetUrl("not a url")).toBe(false)

    fetchImpl.mockReset().mockResolvedValueOnce(response(200, { data: [] }))
    await expect(fetchDirectusBookParties("missing", fetchImpl as never)).resolves.toBeNull()
    fetchImpl.mockReset().mockResolvedValueOnce(response(503, {}))
    await expect(fetchDirectusBookParties("book", fetchImpl as never)).rejects.toThrow("libros respondió HTTP 503")
    fetchImpl.mockReset().mockResolvedValueOnce(response(200, { data: [resource] })).mockResolvedValueOnce(response(500, {}))
    await expect(fetchDirectusBookParties("book", fetchImpl as never, true)).rejects.toThrow("extracción respondió HTTP 500")
    delete process.env.DIRECTUS_TOKEN
    await expect(fetchDirectusBookParties("book", fetchImpl as never)).rejects.toThrow("DIRECTUS_TOKEN")
  })

  it("recovers one interrupted Directus read and still requires enrichment for the same book", async () => {
    const resource = { id: "book", contributors: [{ display_name: "Author", contributor_id: "a" }],
      organizations: [{ name: "Publisher", organization_id: "p" }], supporting_resources: [] }
    const failure = Object.assign(new TypeError("fetch failed"), { cause: { code: "ETIMEDOUT" } })
    const fetchImpl = jest.fn().mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(response(200, { data: [resource] }))
      .mockResolvedValueOnce(response(200, { data: [{ book_id: "other", extraction_status: "completed" }] }))
    await expect(fetchDirectusBookParties("9788433980830", fetchImpl as never, true)).resolves.toEqual(
      expect.objectContaining({ bookId: "book", enrichmentStatus: "pending" }))
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(fetchImpl.mock.calls[0]).toEqual(fetchImpl.mock.calls[1])
    expect(fetchImpl.mock.calls[2][0]).toContain("pending_books")
  })

  it("recovers a transport failure during read-only Akeneo authentication without changing the book", async () => {
    const failure = Object.assign(new TypeError("fetch failed"), { cause: { code: "ETIMEDOUT" } })
    const fetchImpl = jest.fn().mockRejectedValueOnce(failure)
      .mockResolvedValueOnce(response(200, { access_token: "access" }))
      .mockResolvedValueOnce(response(200, { identifier: "9788433980830", values: { onix_title: [{ data: "Book" }] } }))
    await expect(fetchAkeneoBook("9788433980830", fetchImpl as never)).resolves.toEqual(expect.objectContaining({ title: "Book" }))
    expect(fetchImpl).toHaveBeenCalledTimes(3)
    expect(fetchImpl.mock.calls[0]).toEqual(fetchImpl.mock.calls[1])
    expect(fetchImpl.mock.calls[2][0]).toContain("/products/9788433980830")
  })

  it("handles missing and invalid Directus public origins without accepting lookalike assets", () => {
    delete process.env.DIRECTUS_PUBLIC_URL
    delete process.env.DIRECTUS_URL
    expect(isDirectusAssetUrl("https://directus.test/assets/file")).toBe(false)
    process.env.DIRECTUS_PUBLIC_URL = "not a url"
    expect(isDirectusAssetUrl("https://directus.test/assets/file")).toBe(false)
  })

  it("maps malformed and fallback Akeneo values without inventing metadata", () => {
    process.env.DIRECTUS_PUBLIC_URL = "https://assets.example.test/base/"
    const mapped = mapAkeneoProduct({
      identifier: undefined, enabled: false, categories: "not-an-array",
      values: {
        label: [{ data: "  Fallback title  " }],
        page_count: [{ data: { amount: "not-a-number" } }],
        product_form: [{ data: "ZZ" }],
        publication_date: [{ data: "unknown" }],
        language: [{ data: "zzz" }],
        subjects: [{ data: [1, "DNC", null] }],
        genre: [{ data: "Árbol / Niño" }],
        onix_price: [{ data: [null, "bad", { amount: -1, currency: "EUR" }, { amount: 4, currency: "USD" }] }],
        cover_url: [{ data: "https://assets.example.test/base/assets/cover" }],
      },
    })
    expect(mapped).toEqual(expect.objectContaining({ isbn: "", enabled: false, title: "Fallback title",
      categories: [], pageCount: undefined, format: "ZZ", publicationDate: "unknown",
      year: undefined, language: "zzz", subjects: ["DNC"], genre: "Árbol / Niño",
      collectionSlug: "arbol-nino", pvpEur: undefined }))
    expect(mapped.cover?.source).toBe("akeneo")

    const derived = mapAkeneoProduct({ identifier: "x", values: {
      subjects: [{ data: ["PN"] }], onix_year: [{ data: "2020" }], onix_price: [{ data: "bad" }],
    } })
    expect(derived.genre).toBe("Ensayo"); expect(derived.year).toBe(2020); expect(derived.pvpEur).toBeUndefined()
    const empty = mapAkeneoProduct({ identifier: "x", values: { genre: [{ data: "---" }] } })
    expect(empty.collectionSlug).toBeUndefined()
  })

  it("maps Directus fallback rows, rejects incomplete parties and tolerates absent asset origin", () => {
    delete process.env.DIRECTUS_PUBLIC_URL; delete process.env.DIRECTUS_URL
    const fallback = mapDirectusBook({ id: 7, contributors: [
      { role_code: "B01", display_name: "Displayed", contributor_id: "author-id", biography: "Row bio" },
    ], organizations: [{ name: "Publisher row", organization_id: "publisher-id" }],
      supporting_resources: [null, { content_type: "01", resource_mode: "03", file_id: "cover" }] })
    expect(fallback).toEqual(expect.objectContaining({ bookId: "7", assets: [],
      author: expect.objectContaining({ id: "author-id", name: "Displayed", biography: "Row bio", image: undefined }),
      publisher: expect.objectContaining({ id: "publisher-id", name: "Publisher row", logo: undefined }) }))
    expect(mapDirectusBook({ id: "bad", contributors: [], organizations: [] })).toBeNull()
  })

  it("uses pending status when the enrichment row belongs to another Directus book", async () => {
    const resource = { id: "book", contributors: [{ display_name: "Author", contributor_id: "a" }],
      organizations: [{ name: "Publisher", organization_id: "p" }], supporting_resources: [] }
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(response(200, { data: [resource] }))
      .mockResolvedValueOnce(response(200, { data: [{ book_id: "other", extraction_status: "completed" }] }))
    await expect(fetchDirectusBookParties("isbn", fetchImpl as never, true)).resolves.toEqual(
      expect.objectContaining({ enrichmentStatus: "pending" }))
  })

  it("covers inventory-image publication states", () => {
    const complete = { isbn: "i", enabled: true, title: "Title", description: "Description" } as AkeneoBook
    const parties = { bookId: "b", author: { id: "a", name: "A" }, publisher: { id: "p", name: "P" }, assets: [] } as DirectusBookParties
    expect(determineCatalogStatus({ akeneo: complete, directus: parties, hasCopPrice: false, inventoryCover: true })).toBe("awaiting_price")
    expect(determineCatalogStatus({ akeneo: complete, directus: parties, hasCopPrice: true, inventoryCover: true })).toBe("ready")
    expect(determineCatalogStatus({ akeneo: { ...complete, title: "i" }, directus: parties, hasCopPrice: true, inventoryCover: true })).toBe("awaiting_sources")
  })
})
