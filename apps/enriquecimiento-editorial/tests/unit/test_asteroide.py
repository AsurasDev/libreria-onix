import unittest
from scrapy.http import HtmlResponse
from enrichment.asteroide import parse_book, safe_url, AsteroideSpider, title_key
from enrichment.worker import matching_mapping
from enrichment.onix import write_onix
from test_enrichment import FakeAPI
HTML='''<section><div class="col-md-4"><img src="/images/books/cover.jpg"></div><h1>Comerás flores</h1><div id="sipnosis"><p>Con <i>énfasis</i>, texto seguido.</p><p>Segundo párrafo.</p></div><div class="border"><a href="/autor/lucia-solla-sobral"><h6>Lucía Solla Sobral</h6></a></div><div id="paper"><li><span>ISBN:</span><div>978-84-10178-59-5</div></li><li><span>Publicación:</span><div>Nº de colección: 345 / Septiembre, 2025 (27ª ed.)</div></li><li><span>Número páginas:</span><div>248</div></li></div><div id="ebook"><li><span>ISBN:</span><div>9788410178748</div></li></div></section>'''
def response(body=HTML):return HtmlResponse(url='https://www.librosdelasteroide.com/libro/comeras-flores',body=body.encode(),encoding='utf-8')
class AsteroideTests(unittest.TestCase):
    def test_initials_title_lookup(self):
        self.assertEqual(title_key('KL REICH'),title_key('K. L. Reich'))
    def test_physical_edition_and_paragraphs(self):
        data=parse_book(response(),'9788410178595')
        self.assertEqual(data['synopsis'],'Con énfasis, texto seguido.\n\nSegundo párrafo.')
        self.assertEqual(data['page_count'],248);self.assertEqual(data['publication_date'],'2025-09-01')
        self.assertEqual(data['authors'][0]['name'],'Lucía Solla Sobral')
    def test_ebook_is_not_physical_edition(self):
        with self.assertRaises(ValueError):parse_book(response(),'9788410178748')
    def test_missing_title_and_translation_rows(self):
        with self.assertRaisesRegex(ValueError,'título'):
            parse_book(response(HTML.replace('<h1>Comerás flores</h1>','')),'9788410178595')
        body=HTML.replace('</h1>','</h1><ul><li>Prólogo: Invitado</li><li>Traducción: Ana Pérez</li></ul>',1)
        self.assertEqual(parse_book(response(body),'9788410178595')['translators'],[{'name':'Ana Pérez'}])
    def test_host_allowlist(self):
        for url in ['https://librosdelasteroide.com.evil.test/a','http://www.librosdelasteroide.com/a','https://localhost/a','https://u:p@www.librosdelasteroide.com/a']:
            with self.assertRaises(ValueError):safe_url(url)
    def test_publisher_and_identity_and_retry(self):
        api=FakeAPI();data=parse_book(response(),'9788410178595');book=write_onix(api,data)
        self.assertEqual(api.data['books'][0]['identity_key'],'publisher:asteroide:9788410178595')
        self.assertEqual(api.data['organizations'][0]['name'],'Libros del Asteroide')
        self.assertEqual(write_onix(api,data),book);self.assertEqual(len(api.data['organizations']),1)
        self.assertFalse(api.data['books'][0]['active'])
    def test_allowed_mapping(self):
        mapping={'publisher_text':'LIBROS DEL ASTEROIDE','script_key':'asteroide_v1'}
        self.assertEqual(matching_mapping([mapping],'Libros del Asteroide'),mapping)
    def test_candidates_still_require_exact_isbn(self):
        spider=AsteroideSpider('9788410178595',title='COMERAS FLORES')
        requests=list(spider.catalogue(response('<a href="/libro/wrong"><h4>Comerás flores</h4></a><a href="/libro/right"><h4>Comerás flores</h4></a>')))
        self.assertEqual(len(requests),1)
        retry=list(spider.book(response(HTML.replace('978-84-10178-59-5','9788410178748'))))
        self.assertEqual(retry[0].url,'https://www.librosdelasteroide.com/libro/right')
