export const LEGACY_CATALOG_ISBNS = [
  "9797553066508",
  "9799514106193",
  "9794436873628",
  "9794873489222",
  "9790074582601",
] as const

export const LEGACY_CATALOG_CLEANUP_CONFIRMATION =
  "cleanup-five-isbn-legacy-v1"

export function assertLegacyCatalogCleanupAuthorized(input: {
  confirmation?: string
  backupReference?: string
}): void {
  if (input.confirmation !== LEGACY_CATALOG_CLEANUP_CONFIRMATION) {
    throw new Error(
      `Cleanup cancelado: define LEGACY_CATALOG_CLEANUP_CONFIRM=${LEGACY_CATALOG_CLEANUP_CONFIRMATION}.`
    )
  }
  if (!input.backupReference?.trim()) {
    throw new Error(
      "Cleanup cancelado: LEGACY_CATALOG_BACKUP_REFERENCE debe identificar un respaldo verificado."
    )
  }
}
