import copy,json,unittest,uuid
from pathlib import Path
from unittest.mock import patch
from types import SimpleNamespace
from enrichment.worker import process_one
from scrapy.http import HtmlResponse
from enrichment.anagrama import isbn13,parse_book,safe_url
from enrichment.onix import write_onix
from enrichment.worker import matching_mapping,interrupted_records
class FakeAPI:
    def __init__(self):self.data={}
    def ensure(self,collection,filter,body,key):
        rows=self.data.setdefault(collection,[])
        for r in rows:
            if all(r.get(k)==v['_eq'] for k,v in filter.items()):return copy.deepcopy(r)
        r={'id':str(uuid.uuid4()),**body};rows.append(r);return copy.deepcopy(r)
    def import_cover(self,url,isbn):
        return self.ensure('files',{'isbn':{'_eq':isbn}},{'isbn':isbn,'url':url},isbn)
    def patch(self,collection,id,body):
        row=next(r for r in self.data[collection] if r['id']==id);row.update(body);return row
    def rows(self,collection,filter=None,**kw):return self.data.get(collection,[])
    def call(self,path,method='GET',body=None):
        parts=path.split('/');collection=parts[2]
        if method=='POST':self.data.setdefault(collection,[]).append(body);return body
        return copy.deepcopy(next(r for r in self.data[collection] if r['id']==parts[3]))
class Tests(unittest.TestCase):
    def data(self):return {'isbn13':'9788433980830','title':'Las gratitudes','authors':[{'name':'Delphine de Vigan'}],'translators':[{'name':'Pablo Martín Sánchez'}],'product_form':'BC','page_count':176,'publication_date':'2021-02-10','synopsis':'Texto <script>no ejecutar</script>','cover_url':'https://cms.anagrama-ed.es/cover.jpeg','collections':['Panorama de narrativas']}
    def test_mapping_allowlisted(self):
        m={'publisher_text':'ANAGRAMA','script_key':'anagrama_v1'};self.assertEqual(matching_mapping([m],' Anagrama '),m)
        with self.assertRaises(ValueError):matching_mapping([{**m,'script_key':'evil.py'}],'Anagrama')
    def test_url_constraints(self):
        for u in ['http://www.anagrama-ed.es/a','https://localhost/a','https://www.anagrama-ed.es.evil.test/a']:
            with self.assertRaises(ValueError):safe_url(u)
    def test_writer_idempotent_draft(self):
        a=FakeAPI();id=write_onix(a,self.data());counts={k:len(v) for k,v in a.data.items()};self.assertEqual(id,write_onix(a,self.data()));self.assertEqual(counts,{k:len(v) for k,v in a.data.items()});self.assertEqual(len(a.data['files']),1);self.assertEqual(a.data['supporting_resources'][0]['file_id'],a.data['files'][0]['id']);self.assertFalse(a.data['books'][0]['active']);self.assertEqual(a.data['books'][0]['catalog_status'],'draft')
    def test_preserves_curated_and_escapes_html(self):
        a=FakeAPI();write_onix(a,self.data());a.data['books'][0].update(title='Revisado',catalog_status='published');write_onix(a,self.data());self.assertEqual(a.data['books'][0]['title'],'Revisado');self.assertEqual(a.data['books'][0]['catalog_status'],'published');self.assertIn('&lt;script&gt;',a.data['text_contents'][0]['content'])
    def test_automatic_metadata_approval_requires_complete_extraction(self):
        for complete in [False,True]:
            api=FakeAPI();row={'id':'p','isbn13':'9788433980830','publisher':'ANAGRAMA','extraction_status':'pending'};api.data['pending_books']=[row]
            data={**self.data(),'source_url':'https://www.anagrama-ed.es/libro/example'}
            if not complete:data.pop('page_count')
            def spawn(args,**kwargs):
                Path(args[-1]).write_text(json.dumps(data))
                return SimpleNamespace(poll=lambda:0,returncode=0)
            with patch.dict('os.environ',{'AUTO_APPROVE_METADATA':'1'}),patch('enrichment.worker.subprocess.Popen',side_effect=spawn):
                self.assertEqual(process_one(api,row,{'script_key':'anagrama_v1'}),'completed' if complete else 'error')
            self.assertEqual(api.data['books'][0]['active'],complete)
            self.assertEqual(api.data['pending_books'][0]['extraction_status'],'completed' if complete else 'error')
    def test_isbn_mismatch(self):
        raw='<script type="application/ld+json">'+json.dumps({'@type':'Book','isbn':'9788433980830','name':'Las gratitudes'})+'</script>';r=HtmlResponse(url='https://www.anagrama-ed.es/libro/panorama/x/9788433980830/x',body=raw.encode(),encoding='utf-8')
        with self.assertRaises(ValueError):parse_book(r,'9788433950819')
    def test_anagrama_rejects_invalid_isbn_and_missing_title(self):
        with self.assertRaises(ValueError):isbn13('9788433980831')
        raw='<script type="application/ld+json">'+json.dumps({'@type':'Book','isbn':'9788433980830'})+'</script>'
        response=HtmlResponse(url='https://www.anagrama-ed.es/libro/panorama/x/9788433980830/x',body=raw.encode(),encoding='utf-8')
        with self.assertRaisesRegex(ValueError,'título'):parse_book(response,'9788433980830')
    def test_anagrama_fallback_synopsis_translator_and_collection(self):
        book={'@type':'Book','isbn':'9788433980830','name':'Libro'}
        raw='<script type="application/ld+json">'+json.dumps(book)+'</script><h2>Sinopsis</h2><div>Texto sin párrafo.</div><p>Traducción de Ana Pérez</p><a href="/coleccion/otra">Otra</a><a href="/coleccion/panorama">Panorama</a><a href="/coleccion/panorama">Panorama</a>'
        response=HtmlResponse(url='https://www.anagrama-ed.es/libro/panorama/x/9788433980830/x',body=raw.encode(),encoding='utf-8')
        data=parse_book(response,'9788433980830')
        self.assertEqual(data['synopsis'],'Texto sin párrafo.')
        self.assertEqual(data['translators'],[{'name':'Ana Pérez'}])
        self.assertEqual(data['collections'],['Panorama'])
    def test_anagrama_logo_comes_only_from_its_own_organization(self):
        book={'@type':'Book','isbn':'9788433980830','name':'Libro'}
        logo='https://www.anagrama-ed.es/img/logo.png'
        for organization,expected in [
            ({'name':'Editorial Anagrama','logo':logo},logo),
            ({'name':'Otra editorial','logo':'https://www.anagrama-ed.es/img/otra.png'},None),
            ({'name':'Editorial Anagrama','logo':{'url':logo}},None),
        ]:
            with self.subTest(organization=organization['name']):
                raw='<script type="application/ld+json">'+json.dumps({'@graph':[book,{'@type':'Organization',**organization}]})+'</script>'
                response=HtmlResponse(url='https://www.anagrama-ed.es/libro/panorama/x/9788433980830/x',body=raw.encode(),encoding='utf-8')
                self.assertEqual(parse_book(response,'9788433980830')['publisher_logo_url'],expected)
    def test_synopsis_keeps_inline_names_inside_real_paragraphs(self):
        raw='<script type="application/ld+json">'+json.dumps({'@type':'Book','isbn':'9788433980830','name':'Libro'})+'</script><h2>Sinopsis</h2><div><p>Escrito para <em>Open City</em>, una revista.</p><p>Segundo <strong>párrafo</strong>.</p></div>'
        response=HtmlResponse(url='https://www.anagrama-ed.es/libro/panorama/x/9788433980830/x',body=raw.encode(),encoding='utf-8')
        data=parse_book(response,'9788433980830')
        self.assertEqual(data['synopsis'],'Escrito para Open City, una revista.\n\nSegundo párrafo.')
        api=FakeAPI();write_onix(api,{**self.data(),**data})
        self.assertEqual(api.data['text_contents'][0]['content'],'<p>Escrito para Open City, una revista.</p><p>Segundo párrafo.</p>')
    def test_synopsis_preserves_explicit_line_breaks_without_joining_words(self):
        raw='<script type="application/ld+json">'+json.dumps({'@type':'Book','isbn':'9788433980830','name':'Libro'})+'</script><h2>Sinopsis</h2><div><p>Primer\n  verso<br>Segundo <em>verso</em></p><p>Otro párrafo.</p></div>'
        response=HtmlResponse(url='https://www.anagrama-ed.es/libro/panorama/x/9788433980830/x',body=raw.encode(),encoding='utf-8')
        self.assertEqual(parse_book(response,'9788433980830')['synopsis'],'Primer verso\nSegundo verso\n\nOtro párrafo.')
    def test_interrupted(self):
        a=FakeAPI();a.data={'pending_books':[{'id':'p','run_id':'r'}],'book_extraction_runs':[{'id':'r'}]};self.assertEqual(interrupted_records(a),1);self.assertEqual(a.data['pending_books'][0]['extraction_status'],'interrupted');self.assertEqual(a.data['book_extraction_runs'][0]['status'],'interrupted')
    def test_extraction_error_is_reported_to_pending_and_history(self):
        api=FakeAPI();row={'id':'p','isbn13':'9788433980830','publisher':'ANAGRAMA','extraction_status':'pending'};api.data['pending_books']=[row]
        child=SimpleNamespace(poll=lambda:2,returncode=2)
        with patch('enrichment.worker.subprocess.Popen',return_value=child):
            self.assertEqual(process_one(api,row,{'script_key':'anagrama_v1'}),'error')
        self.assertEqual(api.data['pending_books'][0]['extraction_status'],'error')
        self.assertEqual(api.data['book_extraction_runs'][0]['status'],'error')
if __name__=='__main__':unittest.main()
