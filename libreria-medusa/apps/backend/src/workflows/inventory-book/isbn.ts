const ISBN_13 = /^\d{13}$/

export function isValidIsbn13(value: string): boolean {
  if (!ISBN_13.test(value)) return false

  const digits = [...value].map(Number)
  const checksum = digits
    .slice(0, 12)
    .reduce((sum, digit, index) => sum + digit * (index % 2 === 0 ? 1 : 3), 0)
  const expected = (10 - (checksum % 10)) % 10
  return digits[12] === expected
}

export function requireIsbn13(value: string | null | undefined): string {
  const isbn = value?.trim() ?? ""
  if (!isValidIsbn13(isbn)) {
    throw new Error(`El SKU '${isbn || "(vacío)"}' no es un ISBN-13 canónico válido.`)
  }
  return isbn
}

export function shouldWriteCatalogSyncError(
  metadata: Record<string, unknown> | null | undefined,
  reason: string
): boolean {
  return !(
    metadata?.catalog_sync_status === "error" &&
    metadata?.catalog_sync_error === reason
  )
}
