import { Migration20261211010000 as WishlistRecoveryMigration } from "../../../src/modules/wishlist/migrations/Migration20261211010000"
import { Migration20260830005014 as CurrencyMigration } from "../../../src/modules/currency-equivalence/migrations/Migration20260830005014"
import { Migration20261012010000 as SearchMigration } from "../../../src/modules/search-insights/migrations/Migration20261012010000"
import { Migration20261021010000 as WishlistMigration } from "../../../src/modules/wishlist/migrations/Migration20261021010000"

type MigrationClass = { prototype: { up(): Promise<void>; down(): Promise<void> } }

function migrationOf(Migration: MigrationClass) {
  const migration = Object.create(Migration.prototype) as MigrationClass["prototype"] & { addSql: jest.Mock }
  migration.addSql = jest.fn()
  return migration
}

test.each([
  [CurrencyMigration, "currency_equivalence", "IDX_currency_equivalence_pair_unique"],
  [SearchMigration, "search_vote", "search_vote_visitor"],
  [WishlistMigration, "wishlist_item", "wishlist_item_wishlist_id_foreign"],
] as const)("%p creates its guarded schema and has a destructive rollback", async (Migration, table, invariant) => {
  const migration = migrationOf(Migration)
  await migration.up()
  const up = migration.addSql.mock.calls.map(([sql]) => sql).join("\n")
  expect(up).toContain(table)
  expect(up).toContain(invariant)
  expect(up.toLowerCase()).toMatch(/if (not )?exists/)

  migration.addSql.mockClear()
  await migration.down()
  const down = migration.addSql.mock.calls.map(([sql]) => sql).join("\n")
  const tableName = table === "search_vote" ? table : `"${table}"`
  expect(down).toContain(`drop table if exists ${tableName}`)
})


test("Wishlist recovery expands only the import-stage schema and keeps historical tables intact", async () => {
  const migration = migrationOf(WishlistRecoveryMigration)
  await migration.up()
  const statements: string[] = migration.addSql.mock.calls.map(([sql]) => String(sql))
  expect(statements).toHaveLength(3)
  for (const sql of statements) {
    expect(sql.toLowerCase()).toContain("if not exists")
    expect(sql).toContain('"book_import_stage"')
    expect(sql).toMatch(/^(?:create table|create (?:unique )?index) if not exists /i)
    expect(sql).not.toMatch(/"wishlist(?:_item)?"/)
  }
  expect(statements.some(sql => /create unique index/i.test(sql) && /"product_id"/.test(sql) && /deleted_at/i.test(sql))).toBe(true)
})


test("Wishlist recovery rollback retains existing import-stage data", async () => {
  const migration = migrationOf(WishlistRecoveryMigration)
  await migration.down()
  expect(migration.addSql).not.toHaveBeenCalled()
})
