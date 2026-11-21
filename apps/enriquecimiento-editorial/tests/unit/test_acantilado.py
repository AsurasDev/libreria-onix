import unittest
from scrapy.http import HtmlResponse
from enrichment.acantilado import parse_book,excerpt_date,safe_url,AcantiladoSpider
from enrichment.worker import matching_mapping
from enrichment.onix import write_onix
from test_enrichment import FakeAPI
HTML='''<h1 class="producto_titulo">Momentos estelares</h1><div class="cont_datos"><p><span class="leyenda">ISBN:</span> 978-84-95359-92-6</p><p><span class="leyenda">Autor:</span><a href="/persona/stefan-zweig/">Stefan Zweig</a></p><p><span class="leyenda">Traductor:</span><a>Berta Vias Mahou</a></p><p><span class="leyenda">Páginas:</span> 312</p><p><span class="leyenda">Colección:</span><a>El Acantilado</a>, 64</p><p><span class="leyenda">Encuadernación:</span> Rústica cosida</p></div><div class="sinopsis"><p>Una <em>historia</em> completa.</p><p>Otra.</p></div><div class="woocommerce-product-gallery__image"><a href="/wp-content/uploads/cover.jpg"></a></div><div class="btportada"><a href="/wp-content/uploads/extracto.pdf">Extracto del libro</a></div>'''
def response(body=HTML,url='https://www.acantilado.es/catalogo/momentos-estelares-de-la-humanidad/'):
    return HtmlResponse(url=url,body=body.encode(),encoding='utf-8')
class AcantiladoTests(unittest.TestCase):
    def test_physical_book(self):
        d=parse_book(response(),'9788495359926')
        self.assertEqual(d['page_count'],312);self.assertEqual(d['authors'][0]['name'],'Stefan Zweig')
        self.assertEqual(d['translators'][0]['name'],'Berta Vias Mahou')
        self.assertEqual(d['synopsis'],'Una historia completa.\n\nOtra.')
        self.assertEqual(d['collections'],['El Acantilado']);self.assertIsNone(d['publication_date'])
        with self.assertRaises(ValueError):parse_book(response(),'9788410171787')
    def test_plural_authors_and_translators_preserve_individual_people(self):
        body=HTML.replace('<span class="leyenda">Autor:</span><a href="/persona/stefan-zweig/">Stefan Zweig</a>', '<span class="leyenda">Autores:</span><a href="/persona/stefan-zweig/">Stefan Zweig</a> y <a href="/persona/joseph-roth/">Joseph Roth</a>')
        body=body.replace('<span class="leyenda">Traductor:</span><a>Berta Vias Mahou</a>', '<span class="leyenda">Traductores:</span><a>Berta Vias Mahou</a> y <a>Joan Fontcuberta</a>')
        d=parse_book(response(body),'9788495359926')
        self.assertEqual([p['name'] for p in d['authors']],['Stefan Zweig','Joseph Roth'])
        self.assertEqual([p['name'] for p in d['translators']],['Berta Vias Mahou','Joan Fontcuberta'])

    def test_ignores_unlabelled_fields_and_non_excerpt_links_and_requires_title(self):
        body=HTML.replace('<div class="cont_datos">','<div class="cont_datos"><p>Texto sin etiqueta</p>')
        body=body.replace('<div class="btportada">','<div class="btportada"><a href="/ayuda">Ayuda</a>')
        self.assertTrue(parse_book(response(body),'9788495359926')['excerpt_url'].endswith('.pdf'))
        with self.assertRaisesRegex(ValueError,'título'):
            parse_book(response(HTML.replace('<h1 class="producto_titulo">Momentos estelares</h1>','')),'9788495359926')

    def test_date_requires_matching_isbn_and_first_edition(self):
        text='isbn: 978-84-95359-92-6\nvigesimoquinta reimpresión septiembre de 2021\nprimera edición octubre de 2002'
        self.assertEqual(excerpt_date(text,'9788495359926'),'2002-10-01')
        self.assertIsNone(excerpt_date(text,'9788410171787'))
        self.assertIsNone(excerpt_date(text.split('primera')[0],'9788495359926'))
        self.assertIsNone(excerpt_date('© 2002 '+text.split('primera')[0],'9788495359926'))
    def test_no_foreign_sources(self):
        for u in ['https://www.acantilado.es.evil.test/a','http://www.acantilado.es/a','https://u:p@www.acantilado.es/a']:
            with self.assertRaises(ValueError):safe_url(u)
    def test_mapping_and_idempotent_writer(self):
        m={'publisher_text':'ACANTILADO -','script_key':'acantilado_v1'}
        self.assertEqual(matching_mapping([m],'acantilado -'),m)
        api=FakeAPI();d=parse_book(response(),'9788495359926');bid=write_onix(api,d)
        self.assertEqual(write_onix(api,d),bid);self.assertEqual(api.data['books'][0]['identity_key'],'publisher:acantilado:9788495359926')
        self.assertFalse(api.data['books'][0]['active'])
    def test_search_ignores_related_and_foreign_links(self):
        s=AcantiladoSpider('9788495359926')
        r=response('<a href="/catalogo/unrelated/">Related</a><h2 class="entry-title"><a href="https://evil.test/catalogo/a/">Bad</a><a href="/catalogo/good/">Good</a></h2>',url='https://www.acantilado.es/?s=9788495359926')
        requests=list(s.search(r));self.assertEqual(len(requests),1);self.assertEqual(requests[0].url,'https://www.acantilado.es/catalogo/good/')
    def test_wrong_author_profile_not_assigned(self):
        s=AcantiladoSpider('9788495359926');d=parse_book(response(),'9788495359926')
        out=list(s.author(response('<main><h1 class="page-title">Otra persona</h1><div class="summary"><p>Otra biografía</p></div></main>'),d,0))[0]
        self.assertNotIn('biography',out['authors'][0]);self.assertEqual(out['authors'][0]['profile_status'],'partial')
