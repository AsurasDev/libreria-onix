import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20260830005014 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`alter table if exists "currency_equivalence" drop constraint if exists "currency_equivalence_pair_unique";`);
    this.addSql(`create table if not exists "currency_equivalence" ("id" text not null, "source_currency" text not null, "target_currency" text not null, "rate" numeric not null, "source" text not null default 'manual', "effective_at" timestamptz not null, "raw_rate" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "currency_equivalence_pkey" primary key ("id"));`);
    this.addSql(`CREATE INDEX IF NOT EXISTS "IDX_currency_equivalence_deleted_at" ON "currency_equivalence" ("deleted_at") WHERE deleted_at IS NULL;`);
    this.addSql(`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_currency_equivalence_pair_unique" ON "currency_equivalence" ("source_currency", "target_currency") WHERE deleted_at IS NULL;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "currency_equivalence" cascade;`);
  }

}
