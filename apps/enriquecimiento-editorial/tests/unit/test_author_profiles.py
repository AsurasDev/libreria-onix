import unittest
from scrapy.http import HtmlResponse
from enrichment.anagrama import parse_author
from enrichment.onix import write_onix
from test_enrichment import FakeAPI
import test_enrichment

class AuthorProfiles(unittest.TestCase):
    def response(self,extra=''):
        return HtmlResponse(url='https://www.anagrama-ed.es/autor/autora-1',body=('''<div><h1>Autora Prueba</h1><div class="prose"><p>Una <strong>biografía</strong>.</p><p>Segundo párrafo.</p><p>Fotografía © Retratista</p></div></div><img src="https://cms.anagrama-ed.es/uploads/media/autores/photo.jpeg" alt="Autora Prueba">'''+extra).encode(),encoding='utf-8')
    def test_profile_and_credit(self):
        p=parse_author(self.response(),'Autora Prueba')
        self.assertEqual(p['biography'],'Una biografía.\n\nSegundo párrafo.')
        self.assertEqual(p['portrait_credit'],'Fotografía © Retratista')
        self.assertEqual(p['profile_status'],'completed')
        self.assertIn('/autores/',p['portrait_url'])
    def test_wrong_author_rejected(self):
        with self.assertRaises(ValueError):parse_author(self.response(),'Otra Persona')
        response=HtmlResponse(url='https://www.anagrama-ed.es/libro/no-es-autor',body=b'<h1>Autora Prueba</h1>',encoding='utf-8')
        with self.assertRaisesRegex(ValueError,'ficha de autor'):parse_author(response,'Autora Prueba')
    def test_absent_photo_is_partial(self):
        r=HtmlResponse(url='https://www.anagrama-ed.es/autor/autora-1',body=b'<div><h1>Autora Prueba</h1><div class="prose"><p>Biografia</p></div></div>',encoding='utf-8')
        self.assertEqual(parse_author(r,'Autora Prueba')['profile_status'],'partial')
    def test_writer_fills_once_and_preserves_editorial_work(self):
        api=FakeAPI()
        api.import_portrait=lambda url,name,source,credit: api.ensure('files',{'url':{'_eq':url}},{'url':url},url)
        data=test_enrichment.Tests().data();data['authors'][0].update(parse_author(self.response(),'Autora Prueba'))
        write_onix(api,data)
        contributor=api.data['contributors'][0];relation=api.data['book_contributors'][0]
        self.assertTrue(contributor['image_file']);self.assertIn('biografía',relation['biography'])
        counts={k:len(v) for k,v in api.data.items()}
        relation['biography']='Biografía revisada';contributor['image_file']='curated-image'
        write_onix(api,data)
        self.assertEqual(relation['biography'],'Biografía revisada');self.assertEqual(contributor['image_file'],'curated-image')
        self.assertEqual(counts,{k:len(v) for k,v in api.data.items()})

    def test_backfill_keeps_publication_and_pending_status(self):
        import json
        from pathlib import Path
        from unittest.mock import patch
        from enrichment.worker import backfill_authors
        api=FakeAPI();data=test_enrichment.Tests().data();bid=write_onix(api,data)
        api.data['books'][0].update(active=True,catalog_status='published')
        row={'id':'pending','isbn13':data['isbn13'],'publisher':'ANAGRAMA','book_id':bid,'extraction_status':'completed','extracted_data':data}
        api.data['pending_books']=[row]
        def scrape(args,**kwargs):
            result={**data,'authors':[{**data['authors'][0],'biography':'Perfil editorial','profile_status':'completed'}],'author_profiles_version':1}
            Path(args[args.index('--output')+1]).write_text(json.dumps(result))
        with patch('enrichment.worker.subprocess.run',side_effect=scrape):backfill_authors(api,row)
        self.assertEqual(row['extraction_status'],'completed')
        self.assertTrue(api.data['books'][0]['active'])
        self.assertEqual(api.data['books'][0]['catalog_status'],'published')
        self.assertEqual(api.data['book_contributors'][0]['biography'],'Perfil editorial')
        self.assertEqual(row['extracted_data']['author_profiles_version'],1)
