import {
  assertLegacyCatalogCleanupAuthorized,
  LEGACY_CATALOG_CLEANUP_CONFIRMATION,
  LEGACY_CATALOG_ISBNS,
} from "../../../src/lib/legacy-catalog-cleanup"

describe("autorización del cleanup legacy", () => {
  it("limita el alcance a los cinco ISBN canónicos", () => {
    expect(LEGACY_CATALOG_ISBNS).toEqual([
      "9797553066508",
      "9799514106193",
      "9794436873628",
      "9794873489222",
      "9790074582601",
    ])
  })

  it("requiere confirmación exacta y referencia de respaldo", () => {
    expect(() =>
      assertLegacyCatalogCleanupAuthorized({
        confirmation: LEGACY_CATALOG_CLEANUP_CONFIRMATION,
        backupReference: "railway-backup-2026-08-29",
      })
    ).not.toThrow()
    expect(() =>
      assertLegacyCatalogCleanupAuthorized({
        confirmation: "sí",
        backupReference: "backup",
      })
    ).toThrow(/LEGACY_CATALOG_CLEANUP_CONFIRM/)
    expect(() =>
      assertLegacyCatalogCleanupAuthorized({
        confirmation: LEGACY_CATALOG_CLEANUP_CONFIRMATION,
      })
    ).toThrow(/LEGACY_CATALOG_BACKUP_REFERENCE/)
  })
})
