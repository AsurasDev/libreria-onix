import unittest
from scrapy.http import HtmlResponse
from enrichment.impedimenta import parse_book,safe_url,ImpedimentaSpider,person_name
from enrichment.worker import apply_supplier_date,matching_mapping
from enrichment.onix import write_onix
from test_enrichment import FakeAPI
HTML='''<div id="main-content"><div class="et_pb_row_0_tb_body"><div class="et_pb_column"><div class="et_pb_text_inner"><p>VERSIÓN PAPEL</p></div><table><tr><td>ISBN</td></tr><tr><td>978-84-17553-03-6</td></tr><tr><td>PÁGINAS</td><td>256</td></tr><tr><td>ENCUADERNACIÓN</td><td>Rústica</td></tr><tr><td>COLECCIÓN</td><td>Impedimenta</td></tr></table><a href="/wp-content/uploads/cover.jpg">Cubierta del libro</a></div><div class="et_pb_column"><div class="et_pb_wc_title"><h1>El verano en que mi madre tuvo los ojos verdes</h1></div><div class="et_pb_text_inner"><p><strong>Traducción de </strong>Marian Ochoa de Eribe</p></div></div></div><div class="et_pb_wc_description"><p>Una <em>historia</em> completa.</p></div><div class="et-dynamic-content-woo--product_description"><p>Otro párrafo.</p></div><div class="et_pb_column"><table><tr><td>ISBN</td><td>9788410171787</td></tr></table></div><div class="profile"><div><figure><img class="foto-autor" src="/wp-content/uploads/author.jpg"></figure></div><div><h2><a href="/archivos/9634">Țîbuleac, Tatiana</a></h2><span id="collapse">Una <i>escritora</i> de Moldavia.</span></div></div></div>'''
def response(body=HTML,url='https://impedimenta.es/producto/el-verano-en-que-mi'):
    return HtmlResponse(url=url,body=body.encode(),encoding='utf-8')
class ImpedimentaTests(unittest.TestCase):
    def test_title_layout_breaks_do_not_change_canonical_identity(self):
        body=HTML.replace('El verano en que mi madre tuvo los ojos verdes','Querido Diego,<br>te abraza Quiela')
        self.assertEqual(parse_book(response(body),'9788417553036')['title'],'Querido Diego, te abraza Quiela')
    def test_physical_book_and_profile(self):
        d=parse_book(response(),'9788417553036');self.assertEqual(d['page_count'],256)
        self.assertEqual(d['authors'][0]['name'],'Tatiana Țîbuleac');self.assertEqual(d['authors'][0]['biography'],'Una escritora de Moldavia.')
        self.assertEqual(d['synopsis'],'Una historia completa.\n\nOtro párrafo.')
        self.assertEqual(d['translators'][0]['name'],'Marian Ochoa de Eribe');self.assertIsNone(d['publication_date'])
        self.assertEqual(person_name('Lem, Stanisław'),'Stanisław Lem')
    def test_ebook_or_other_edition_rejected(self):
        with self.assertRaises(ValueError):parse_book(response(),'9788410171787')
    def test_supplier_date_requires_matching_valid_source(self):
        d=parse_book(response(),'9788417553036');row={'isbn13':d['isbn13'],'publisher':'IMPEDIMENTA','erp_import':'batch','source_metadata':{'EAN':d['isbn13']+'\u00a0','EDITORIAL':'IMPEDIMENTA','FECHA_EDICION':'04-03-2019'}}
        apply_supplier_date(d,row);self.assertEqual(d['publication_date'],'2019-03-04');self.assertEqual(d['publication_date_source_import'],'batch')
        row['source_metadata']['FECHA_EDICION']='31-02-2019';d['publication_date']=None;apply_supplier_date(d,row);self.assertIsNone(d['publication_date'])
        row['source_metadata'].update(FECHA_EDICION='04-03-2019',EAN='9788410171787');apply_supplier_date(d,row);self.assertIsNone(d['publication_date'])
        row['source_metadata'].update(EAN=d['isbn13'],EDITORIAL='OTRA');apply_supplier_date(d,row);self.assertIsNone(d['publication_date'])
    def test_official_or_curated_date_not_replaced(self):
        d={'publisher_key':'impedimenta','publication_date':'2020-01-01'};apply_supplier_date(d,{});self.assertEqual(d['publication_date'],'2020-01-01')
    def test_safe_hosts(self):
        for u in ['http://impedimenta.es/a','https://impedimenta.es.evil.test/a','https://u:p@impedimenta.es/a']:
            with self.assertRaises(ValueError):safe_url(u)
    def test_mapping_and_writer_idempotence(self):
        m={'publisher_text':'IMPEDIMENTA','script_key':'impedimenta_v1'};self.assertEqual(matching_mapping([m],'Impedimenta'),m)
        api=FakeAPI();d=parse_book(response(),'9788417553036');bid=write_onix(api,d);self.assertEqual(write_onix(api,d),bid)
        self.assertEqual(api.data['books'][0]['identity_key'],'publisher:impedimenta:9788417553036');self.assertFalse(api.data['books'][0]['active'])
    def test_unique_redirect_parsed_and_search_filtered(self):
        s=ImpedimentaSpider('9788417553036',title='VERANO OJOS VERDES');self.assertEqual(list(s.search(response()))[0]['isbn13'],'9788417553036')
        r=response('<a href="https://evil.test/producto/otro">No</a><a href="/producto/edicion-especial">Otra</a><a href="/producto/el-verano-en-que-mi">Papel</a>',url='https://impedimenta.es/?s=VERANO')
        req=list(s.search(r));self.assertIn('edicion-especial',req[0].url)
        retry=list(s.book(response(HTML.replace('978-84-17553-03-6','9788410171787'))));self.assertIn('el-verano-en-que-mi',retry[0].url)
