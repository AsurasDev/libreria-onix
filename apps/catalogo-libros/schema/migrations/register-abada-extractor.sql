\set ON_ERROR_STOP on

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '15s';
LOCK TABLE public.publisher_extractors IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
    matching_count integer;
    active_count integer;
BEGIN
    SELECT count(*), count(*) FILTER (WHERE script_key = 'abada_v1' AND enabled IS TRUE)
      INTO matching_count, active_count
      FROM public.publisher_extractors
     WHERE upper(regexp_replace(
         regexp_replace(normalize(publisher_text, NFKD), U&'[\0300-\036F]', '', 'g'),
         '^[[:space:]]+|[[:space:]]+$', '', 'g'
     )) = 'ABADA';

    IF matching_count = 0 THEN
        INSERT INTO public.publisher_extractors (id, publisher_text, script_key, enabled)
        VALUES ('f93be851-b682-5a00-9658-a2b48fad2efb', 'ABADA', 'abada_v1', true);
        RAISE NOTICE 'ABADA → abada_v1: asociación creada';
    ELSIF matching_count = 1 AND active_count = 1 THEN
        RAISE NOTICE 'ABADA → abada_v1: asociación activa existente';
    ELSE
        RAISE EXCEPTION 'ABADA tiene asociaciones duplicadas, incompatibles o desactivadas';
    END IF;
END;
$$;

COMMIT;
