-- Applied after provisioning books.content and book_content_chunks in Directus.
-- The source text stays in books; bounded overlapping chunks make literal
-- phrase retrieval cheap without copying full books into Medusa metadata.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE UNIQUE INDEX IF NOT EXISTS book_content_chunks_book_position
  ON book_content_chunks (book_id, position);
CREATE INDEX IF NOT EXISTS book_content_chunks_search_trgm
  ON book_content_chunks USING gin (search_text gin_trgm_ops);

CREATE OR REPLACE FUNCTION refresh_book_content_chunks() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.content IS NOT DISTINCT FROM OLD.content THEN
    RETURN NEW;
  END IF;
  DELETE FROM book_content_chunks WHERE book_id = NEW.id;
  IF length(coalesce(NEW.content, '')) > 0 THEN
    INSERT INTO book_content_chunks
      (id, book_id, position, character_offset, content, search_text, date_created, date_updated)
    SELECT gen_random_uuid(), NEW.id, ((start_at - 1) / 1800), start_at - 1,
      substring(NEW.content FROM start_at FOR 2048),
      trim(regexp_replace(lower(unaccent(substring(NEW.content FROM start_at FOR 2048))), '[^[:alnum:]]+', ' ', 'g')),
      now(), now()
    FROM generate_series(1, length(NEW.content), 1800) AS start_at;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS books_content_index ON books;
CREATE TRIGGER books_content_index AFTER INSERT OR UPDATE OF content ON books
FOR EACH ROW EXECUTE FUNCTION refresh_book_content_chunks();

-- Backfill a source text that existed before this migration was installed.
INSERT INTO book_content_chunks
  (id, book_id, position, character_offset, content, search_text, date_created, date_updated)
SELECT gen_random_uuid(), b.id, ((start_at - 1) / 1800), start_at - 1,
  substring(b.content FROM start_at FOR 2048),
  trim(regexp_replace(lower(unaccent(substring(b.content FROM start_at FOR 2048))), '[^[:alnum:]]+', ' ', 'g')),
  now(), now()
FROM books b CROSS JOIN LATERAL generate_series(1, length(coalesce(b.content, '')), 1800) AS start_at
ON CONFLICT (book_id, position) DO NOTHING;
