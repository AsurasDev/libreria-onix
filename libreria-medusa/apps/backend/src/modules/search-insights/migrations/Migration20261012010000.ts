import { Migration } from "@medusajs/framework/mikro-orm/migrations"
export class Migration20261012010000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table if not exists search_vote (id text primary key, term text not null, visitor_day text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz null);`)
    this.addSql(`create index if not exists search_vote_recent on search_vote (created_at, term);`)
    this.addSql(`create index if not exists search_vote_visitor on search_vote (visitor_day);`)
  }
  override async down(): Promise<void> { this.addSql(`drop table if exists search_vote;`) }
}
