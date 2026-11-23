import html, json, tempfile, unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from enrichment.repair_synopsis import repair


class SynopsisRepair(unittest.TestCase):
    def run_repair(self, edited=False, changed_source=False, apply=True, concurrent=False, robots_allowed=True, previous=None, missing=()):
        previous = previous if previous is not None else 'Texto para\nOpen City\n, una revista.'
        old = ''.join('<p>'+html.escape(p)+'</p>' for p in previous.splitlines())
        text = {'id':'text_1','book_id':'book_1','content':'Revisado a mano.' if edited else old}
        api = SimpleNamespace()
        def rows(collection, filters, **kwargs):
            if concurrent and 'id' in filters:
                return [{**text, 'content':'Cambio concurrente.'}]
            return [text.copy()]
        api.rows = rows
        writes = []
        def call(path, method, updates):
            writes.extend(updates)
            text.update(updates[0])
        api.call = call
        body = '<script type="application/ld+json">'+json.dumps({'@type':'Book','isbn':'9788433920881','name':'Libro'})+'</script><h2>Sinopsis</h2><div><p>Texto para <em>Open City</em>, una revista'+(' nueva' if changed_source else '')+'.</p></div>'
        robots_text='User-agent: *\nAllow: /' if robots_allowed else 'User-agent: *\nDisallow: /'
        response = SimpleNamespace(content=body.encode(), text=robots_text, url='https://www.anagrama-ed.es/libro/x/y/9788433920881/z', raise_for_status=lambda:None)
        session = SimpleNamespace(headers={}, get=lambda *args, **kwargs: response)
        row = {'isbn13':'9788433920881','book_id':'book_1','source_url':response.url,'extracted_data':{'synopsis':previous}}
        for key in missing:
            row.pop(key)
        with tempfile.TemporaryDirectory() as folder, patch('enrichment.repair_synopsis.requests.Session', return_value=session):
            audit = repair(api, [row], Path(folder)/'audit.json', apply=apply, delay=0)
        return text, writes, audit

    def test_repairs_only_formatting_and_records_old_content(self):
        text, writes, audit = self.run_repair()
        self.assertEqual(text['content'],'<p>Texto para Open City, una revista.</p>')
        self.assertEqual(len(writes),1)
        self.assertEqual(audit[0]['status'],'repaired')
        self.assertIn('<p>Open City</p>',audit[0]['old'])

    def test_preserves_curated_text_and_changed_source(self):
        for options in [{'edited':True},{'changed_source':True}]:
            _, writes, audit = self.run_repair(**options)
            self.assertFalse(writes)
            self.assertTrue(audit[0]['status'].startswith('preserved_'))

    def test_dry_run_keeps_source_untouched(self):
        _, writes, audit = self.run_repair(apply=False)
        self.assertFalse(writes)
        self.assertEqual(audit[0]['status'],'planned')

    def test_skips_healthy_or_incomplete_candidates(self):
        for previous in ['Sin saltos', 'Primer párrafo.\nSegundo párrafo.']:
            _, writes, audit = self.run_repair(previous=previous)
            self.assertFalse(writes)
            self.assertEqual(audit,[])
        # A split synopsis without its book or its source page cannot be repaired.
        for missing in [('book_id',), ('source_url',), ('book_id', 'source_url')]:
            _, writes, audit = self.run_repair(missing=missing)
            self.assertFalse(writes)
            self.assertEqual(audit,[])

    def test_honors_robots_and_preserves_concurrent_edits(self):
        _, writes, audit = self.run_repair(robots_allowed=False)
        self.assertFalse(writes)
        self.assertEqual(audit[0]['status'],'robots_disallowed')
        _, writes, audit = self.run_repair(concurrent=True)
        self.assertFalse(writes)
        self.assertEqual(audit[0]['status'],'preserved_concurrent_edit')
