"""Repair only unchanged, machine-generated Anagrama paragraph splits.

Dry-run by default. Credentials come from DIRECTUS_URL / DIRECTUS_TOKEN.
An audit JSON preserves old/new content; curated or changed prose is never replaced.
"""
import argparse, html, json, re, time
from pathlib import Path
import requests
from urllib.robotparser import RobotFileParser
from scrapy.http import HtmlResponse
from .anagrama import parse_book, safe_url
from .directus import Directus


def repair(api, rows, audit_path, apply=False, delay=2):
    audit = []
    pending = []
    texts_by_book = {}
    for text in api.rows('text_contents', {'text_type': {'_eq': '03'}}, fields='id,book_id,content'):
        texts_by_book.setdefault(text['book_id'], []).append(text)

    def save():
        Path(audit_path).write_text(json.dumps(audit, ensure_ascii=False, indent=2))

    def flush():
        if not apply or not pending:
            return
        current = {x['id']: x['content'] for x in api.rows('text_contents', {'id': {'_in': [x['text_id'] for x in pending]}}, fields='id,content')}
        updates = []
        for record in pending:
            if current.get(record['text_id']) != record['old']:
                record['status'] = 'preserved_concurrent_edit'
            else:
                updates.append({'id': record['text_id'], 'content': record['new']})
        # A batch emits one catalog event instead of a full reconciliation per book.
        if updates:
            api.call('/items/text_contents', 'PATCH', updates)
            for record in pending:
                if record['status'] == 'planned':
                    record['status'] = 'repaired'
        pending.clear()
        save()
    session = requests.Session()
    session.headers['User-Agent'] = 'LibreriaCatalogBot/1.0 (bibliographic metadata)'
    robots = RobotFileParser('https://www.anagrama-ed.es/robots.txt')
    robots_response = session.get(robots.url, timeout=(10, 40))
    robots_response.raise_for_status()
    robots.parse(robots_response.text.splitlines())
    for index, row in enumerate(rows):
        previous = (row.get('extracted_data') or {}).get('synopsis') or ''
        if '\n' not in previous or not row.get('book_id') or not row.get('source_url'):
            continue
        # Complete sentences in separate paragraphs already render correctly.
        # Fetch the source for apparent splits inside a sentence or punctuation.
        if not re.search(r'[^.!?:…»”\n]\n[^\n]|\n\s*[,.;:)\]!?a-záéíóúñ]', previous):
            continue
        record = {'isbn13': row['isbn13'], 'book_id': row['book_id'], 'status': 'unchanged'}
        try:
            old = ''.join('<p>'+html.escape(p)+'</p>' for p in previous.splitlines() if p.strip())
            texts = texts_by_book.get(row['book_id'], [])
            if len(texts) != 1 or texts[0]['content'] != old:
                record['status'] = 'preserved_edited_text'
                continue
            source_url = safe_url(row['source_url'])
            if not robots.can_fetch(session.headers['User-Agent'], source_url):
                record['status'] = 'robots_disallowed'
                continue
            response = session.get(source_url, timeout=(10, 40))
            response.raise_for_status()
            safe_url(response.url)
            source = HtmlResponse(url=response.url, body=response.content, encoding='utf-8')
            data = parse_book(source, row['isbn13'])
            compact = lambda value: re.sub(r'\s+', '', value)
            if compact(data['synopsis']) != compact(previous):
                record['status'] = 'preserved_changed_source'
                continue
            new = ''.join('<p>'+html.escape(p)+'</p>' for p in data['synopsis'].splitlines() if p.strip())
            if new != old:
                record.update(text_id=texts[0]['id'], old=old, new=new,
                              source_url=row['source_url'], status='planned')
                # Save the recovery evidence before the mutation.
                pending.append(record)
        except Exception as error:
            record.update(status='error', error=str(error)[:300])
        finally:
            audit.append(record)
            save()
            if len(pending) >= 25:
                flush()
            if index % 25 == 0:
                print(json.dumps({'processed': index+1, 'total': len(rows), 'repaired': sum(x['status']=='repaired' for x in audit)}, ensure_ascii=False), flush=True)
            time.sleep(delay)
    flush()
    return audit


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--audit', required=True)
    args = parser.parse_args()
    api = Directus()
    rows = api.rows('pending_books', {'publisher': {'_eq': 'ANAGRAMA'}, 'extraction_status': {'_eq': 'completed'}}, limit=-1)
    repair(api, rows, args.audit, apply=args.apply)


if __name__ == '__main__':
    main()
