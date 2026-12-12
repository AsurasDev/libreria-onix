export type CatalogSyncStatus =
  | "pending"
  | "awaiting_sources"
  | "awaiting_price"
  | "awaiting_availability"
  | "ready"
  | "error"

export type CatalogImageReference = {
  url: string
  source: "akeneo" | "directus"
  fileId?: string
}

export type DirectusAssetReference = CatalogImageReference & {
  source: "directus"
  fileId: string
  contentType: string
  resourceMode: string
  mimeType?: string
}

export type AkeneoBook = {
  isbn: string
  enabled: boolean
  title: string
  subtitle?: string
  description?: string
  subjects: string[]
  categories: string[]
  cover?: CatalogImageReference
  pageCount?: number
  productForm?: string
  format?: string
  publicationDate?: string
  year?: number
  language?: string
  country?: string
  salesTerritory: string[]
  weight?: number
  height?: number
  width?: number
  editionType?: string
  editionNumber?: number
  editionStatement?: string
  audience?: string
  genre?: string
  collectionSlug?: string
  pvpEur?: number
}

export type DirectusParty = {
  id: string
  name: string
  biography?: string
  image?: CatalogImageReference
}

export type DirectusPublisher = {
  id: string
  name: string
  logo?: CatalogImageReference
}

export type DirectusBookParties = {
  bookId: string
  enrichmentStatus?: string
  title?: string
  pageCount?: number
  productForm?: string
  author: DirectusParty
  publisher: DirectusPublisher
  assets: DirectusAssetReference[]
}

export type CatalogProjection = {
  akeneo: AkeneoBook
  directus: DirectusBookParties
}

export type ReconcileInventoryBookInput = {
  inventoryItemId: string
}

export type ReconcileInventoryBookResult = {
  isbn?: string
  inventoryItemId: string
  productId?: string
  variantId?: string
  status: CatalogSyncStatus
  reason?: string
  /** A recognized transport interruption after the bounded source-read retry.
   * The ERP snapshot must not acknowledge this item as durably processed. */
  retryableSourceRead?: boolean
}
