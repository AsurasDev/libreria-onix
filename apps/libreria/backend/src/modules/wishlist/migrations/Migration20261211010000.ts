import { Migration } from "@medusajs/framework/mikro-orm/migrations"

/** Expand existing installations whose historical Wishlist migration is applied. */
export class Migration20261211010000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table if not exists "book_import_stage" ("id" text not null, "product_id" text not null, "stage" text check ("stage" in ('evaluacion', 'camino', 'local')) not null, "updated_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "book_import_stage_pkey" primary key ("id"));`)
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_book_import_stage_deleted_at" ON "book_import_stage" ("deleted_at") WHERE deleted_at IS NULL;`)
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_book_import_stage_product_unique" ON "book_import_stage" ("product_id") WHERE deleted_at IS NULL;`)
  }

  override async down(): Promise<void> {
    // Retain schema and import-stage records when rolling back application code.
    // The table can also predate this recovery migration on fresh installations.
  }
}
