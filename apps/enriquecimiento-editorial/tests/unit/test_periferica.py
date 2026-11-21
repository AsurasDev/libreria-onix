import unittest
from scrapy.http import HtmlResponse
from enrichment.periferica import parse_book,safe_url,PerifericaSpider,search_terms
from enrichment.worker import matching_mapping
from enrichment.onix import write_onix
from test_enrichment import FakeAPI
HTML='''<header><img src="/wp-content/uploads/logo.png"></header><div class="summary"><h1 class="entry-title-details">La cruz torcida</h1><span class="product-block-author"><a href="/autor/carson-sally/">Sally Carson</a></span><div id="description"><p>Una <em>historia</em> completa.</p><p>Otro párrafo.</p></div></div><div class="photo-book-details"><img src="/wp-content/uploads/cover.jpg"></div><div class="woocommerce-product-gallery"><div class="product-description-element">ISBN: <span>978-84-10171-77-0</span></div><div class="product-description-element">isbn ebook: <span>978-84-10171-78-7</span></div><div class="product-description-element">Publicación: <span>03/2026</span></div><div class="product-description-element">Páginas: <span>352</span></div><div class="product-description-element">Traducción de: <span>Jesús González Yumar</span></div><div class="product-description-element">Colección: <span>Largo recorrido</span></div></div><aside id="secondary"><div><div class="autor-image"><img src="/wp-content/uploads/author.jpg"></div><div><div><a class="product-block-title" href="/autor/carson-sally/">Sally Carson</a></div><div id="descriptionCv"><p>Sally Carson, <i>escritora</i>.</p></div></div></div></aside>'''
def response(body=HTML):return HtmlResponse(url='https://www.editorialperiferica.com/libros/la-cruz-torcida/',body=body.encode(),encoding='utf-8')
class PerifericaTests(unittest.TestCase):
    def test_exact_physical_isbn_and_metadata(self):
        d=parse_book(response(),'9788410171770')
        self.assertEqual(d['synopsis'],'Una historia completa.\n\nOtro párrafo.')
        self.assertEqual(d['page_count'],352);self.assertEqual(d['publication_date'],'2026-03-01')
        self.assertEqual(d['translators'][0]['name'],'Jesús González Yumar')
        self.assertEqual(d['authors'][0]['biography'],'Sally Carson, escritora.')
        self.assertEqual(d['authors'][0]['profile_status'],'completed')
        self.assertEqual(d['authors'][0]['portrait_url'],'https://www.editorialperiferica.com/wp-content/uploads/author.jpg')
    def test_unique_search_redirect_is_parsed(self):
        spider=PerifericaSpider('9788410171770',title='CRUZ TORCIDA,LA')
        self.assertEqual(list(spider.search(response()))[0]['isbn13'],'9788410171770')
    def test_ebook_rejected(self):
        with self.assertRaises(ValueError):parse_book(response(),'9788410171787')
    def test_ignores_unstructured_fields_and_duplicate_authors_and_requires_title(self):
        body=HTML.replace('<div class="product-description-element">ISBN:', '<div class="product-description-element">Sin estructura</div><div class="product-description-element">ISBN:')
        body=body.replace('</span><div id="description">','</span><span class="product-block-author"><a href="/autor/carson-sally/">Sally Carson</a></span><div id="description">')
        self.assertEqual(len(parse_book(response(body),'9788410171770')['authors']),1)
        with self.assertRaisesRegex(ValueError,'título'):
            parse_book(response(HTML.replace('<h1 class="entry-title-details">La cruz torcida</h1>','')),'9788410171770')
    def test_invalid_source_urls(self):
        for url in ['http://www.editorialperiferica.com/a','https://www.editorialperiferica.com.evil.test/a','https://localhost/a','https://u:p@www.editorialperiferica.com/a']:
            with self.assertRaises(ValueError):safe_url(url)
    def test_writer_identity_publisher_and_retries(self):
        api=FakeAPI();data=parse_book(response(),'9788410171770');bid=write_onix(api,data)
        self.assertEqual(api.data['books'][0]['identity_key'],'publisher:periferica:9788410171770')
        self.assertEqual(api.data['organizations'][0]['name'],'Periférica')
        self.assertEqual(write_onix(api,data),bid);self.assertEqual(len(api.data['organizations']),1)
        self.assertFalse(api.data['books'][0]['active'])
    def test_exact_mapping_and_title_terms(self):
        m={'publisher_text':'PERIFERICA','script_key':'periferica_v1'}
        self.assertEqual(matching_mapping([m],'Periférica'),m)
        self.assertEqual(search_terms('CRUZ TORCIDA,LA'),'CRUZ TORCIDA')
    def test_candidates_verify_isbn_and_ignore_navigation(self):
        s=PerifericaSpider('9788410171770',title='CRUZ TORCIDA,LA')
        search_response=HtmlResponse(url='https://www.editorialperiferica.com/?s=CRUZ&post_type=product',body=('<a href="/libros/">Libros</a><a href="https://evil.test/libros/a/">Libro</a><a href="/libros/edicion-otra/">Otra</a><a href="/libros/edicion-impresa/">Papel</a>').encode(),encoding='utf-8')
        requests=list(s.search(search_response))
        self.assertEqual(len(requests),1);self.assertIn('edicion-otra',requests[0].url)
        retry=list(s.book(response(HTML.replace('978-84-10171-77-0','978-84-10171-78-7'))))
        self.assertIn('edicion-impresa',retry[0].url)
    def test_unmatched_profile_not_assigned_to_another_author(self):
        d=parse_book(response(HTML.replace('href="/autor/carson-sally/">Sally Carson</a></div>','href="/autor/otro/">Otro</a></div>')),'9788410171770')
        self.assertNotIn('biography',d['authors'][0])
