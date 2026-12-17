import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock
from scrapy.http import HtmlResponse
from enrichment.trotta import parse_book, parse_author, safe_url, book_url, TrottaSpider
from enrichment.worker import apply_supplier_date, matching_mapping
from enrichment.onix import write_onix
from enrichment.media_urls import safe_url as media_url
from test_enrichment import FakeAPI
from test_spider_lifecycle import TEMP_ROOT

ISBN = '9788498790474'
HTML = '''<div id="det" class="det1"><div class="caja_detalle layTwo"><div class="fila_intro">
<div class="datos_libro"><div class="titBlock">
<a href="/autores/martin-heidegger/541/" class="det2"><h3>Martin  Heidegger</h3></a>
<h4>Ser y tiempo</h4><h5>Edición revisada.</h5>
<p class="coleccion"><cite><a href="/colecciones/estructuras-y-procesos-filosofia/10/">Estructuras y Procesos. Filosofía</a></cite></p>
<p class="coleccion"><cite><a href="/bibliotecas-de-autor/biblioteca-heidegger/9/">Biblioteca Heidegger</a></cite></p>
</div><div class="det_text_intro"><div><p>Título original: Sein und Zeit</p>
<p>Traducción de <a href="/autores/jorge-eduardo-rivera/1094/" class="det2">Jorge Eduardo Rivera</a></p>
<p>Edición de <a href="/autores/editor/1/" class="det2">Un Editor</a></p></div></div></div>
<div class="img_det"><img class="img_libro_nov" src="/static/img/portadas/9788498790474_small.png">
<div class="lupa"><div><a href="/static/img/portadas/9788498790474_pUPLren.png" class="zoom">ampliar imagen</a></div></div>
<div class="detalles"><div class="caja_precios"><ul class="bookFormats"><li class="format"><div title="papel" class="formatType"><span>papel:</span><strong class="pvp">37,00 €</strong></div></li></ul></div>
<div><p>ISBN: 978-84-9879-047-4</p><p>492 páginas</p><p>3ª edición, 7 reimpresión</p><p>Fecha de publicación: marzo 2025</p>
<p>Encuadernado en Tapa dura</p><p>Dimensiones: 145 x 230 mm, peso 720 g</p></div></div></div>
<div class="datos"><div class="descripcion"><p>La presente <em>traducción</em>.<br />&nbsp;<br />Segundo párrafo.</p></div></div>
</div></div></div>'''
AUTHOR = '''<div id="det" class="det2"><div class="caja_detalle"><div class="fila_intro">
<div class="img_det"><img class="img_libro_nov" src="/static/img/autores/heidegger.jpg"></div>
<div class="datos_libro"><h3>Martin Heidegger</h3></div>
<div class="det_text_intro"><p>Filósofo <em>alemán</em>.</p></div></div>
<div class="fila_info_enlaces"><div class="datos_libro"><h3>Martin Heidegger</h3></div></div></div></div>'''


def response(body=HTML, url='https://www.trotta.es/libros/ficha/9788498790474/'):
    return HtmlResponse(url=url, body=body.encode(), encoding='utf-8')


def celesa_row(**source_values):
    return {
        'isbn13': ISBN,
        'publisher': 'Trotta',
        'erp_import': 'qa-trotta-celesa',
        'source_metadata': {
            'EAN': '978-84-9879-047-4',
            'EDITORIAL': ' TROTTA ',
            'FECHA_EDICION': '10-03-2003',
            **source_values,
        },
    }


def attach(spider):
    spider.crawler = SimpleNamespace(stats=Mock())
    return spider


def started(spider):
    async def collect():
        return [request async for request in spider.start()]
    return asyncio.run(collect())


class TrottaParserTests(unittest.TestCase):
    def test_physical_book(self):
        d = parse_book(response(), ISBN)
        self.assertEqual((d['title'], d['subtitle']), ('Ser y tiempo', 'Edición revisada'))
        self.assertEqual(d['authors'], [{'name': 'Martin Heidegger', 'url': 'https://www.trotta.es/autores/martin-heidegger/541/'}])
        self.assertEqual(d['translators'], [{'name': 'Jorge Eduardo Rivera'}])
        self.assertEqual(d['collections'], ['Estructuras y Procesos. Filosofía'])
        self.assertEqual((d['page_count'], d['product_form']), (492, 'BB'))
        self.assertEqual(d['cover_url'], 'https://www.trotta.es/static/img/portadas/9788498790474_pUPLren.png')
        self.assertEqual(d['synopsis'], 'La presente traducción.\nSegundo párrafo.')
        self.assertEqual((d['publisher_key'], d['publisher']), ('trotta', 'Trotta'))

    def test_reprint_date_is_not_used_as_publication_date(self):
        self.assertIsNone(parse_book(response(), ISBN)['publication_date'])
        first = HTML.replace('3ª edición, 7 reimpresión', '1ª edición')
        self.assertEqual(parse_book(response(first), ISBN)['publication_date'], '2025-03-01')
        unknown = first.replace('marzo 2025', 'primavera 2025')
        self.assertIsNone(parse_book(response(unknown), ISBN)['publication_date'])

    def test_missing_date_uses_celesa_and_keeps_provenance(self):
        data = parse_book(response(), ISBN)
        self.assertIsNone(data['publication_date'])

        apply_supplier_date(data, celesa_row())

        self.assertEqual(data['publication_date'], '2003-03-10')
        self.assertEqual(data['publication_date_precision'], 'day')
        self.assertEqual(data['publication_date_source'], 'Celesa: FECHA_EDICION')
        self.assertEqual(data['publication_date_source_import'], 'qa-trotta-celesa')
        api = FakeAPI()
        write_onix(api, data)
        publication = next(value for value in api.data['book_values'] if value['value_group'] == 'date')
        self.assertEqual(publication['normalized_date'], '2003-03-10')

    def test_editorial_date_takes_precedence_over_celesa(self):
        first_edition = HTML.replace('3ª edición, 7 reimpresión', '1ª edición')
        data = parse_book(response(first_edition), ISBN)

        apply_supplier_date(data, celesa_row())

        self.assertEqual(data['publication_date'], '2025-03-01')
        self.assertEqual(data['publication_date_precision'], 'month')
        self.assertNotIn('publication_date_source', data)

    def test_missing_date_rejects_unmatched_or_invalid_celesa_data(self):
        other_isbn = '9788413642574'
        for case, row in (
            ('otro EAN', celesa_row(EAN=other_isbn)),
            ('otro ISBN extraído', {**celesa_row(EAN=other_isbn), 'isbn13': other_isbn}),
            ('otra editorial', celesa_row(EDITORIAL='ABADA')),
            ('fecha imposible', celesa_row(FECHA_EDICION='31-02-2003')),
            ('año de relleno', celesa_row(FECHA_EDICION='01-01-0101')),
        ):
            with self.subTest(case=case):
                data = parse_book(response(), ISBN)
                apply_supplier_date(data, row)
                self.assertIsNone(data['publication_date'])
                self.assertNotIn('publication_date_source', data)

    def test_rustica_is_paperback(self):
        self.assertEqual(parse_book(response(HTML.replace('Tapa dura', 'Rústica')), ISBN)['product_form'], 'BC')

    def test_other_isbn_missing_paper_or_title_rejected(self):
        with self.assertRaisesRegex(ValueError, 'ISBN'):
            parse_book(response(), '9788413642574')
        with self.assertRaisesRegex(ValueError, 'ISBN'):
            parse_book(response(HTML.replace('<p>ISBN: 978-84-9879-047-4</p>', '')), ISBN)
        with self.assertRaisesRegex(ValueError, 'ISBN'):
            parse_book(response(HTML.replace('978-84-9879-047-4', 'sin ISBN')), ISBN)
        with self.assertRaisesRegex(ValueError, 'papel'):
            parse_book(response(HTML.replace('title="papel"', 'title="ebook"')), ISBN)
        with self.assertRaisesRegex(ValueError, 'título'):
            parse_book(response(HTML.replace('<h4>Ser y tiempo</h4>', '')), ISBN)
        with self.assertRaisesRegex(ValueError, 'ficha'):
            parse_book(response(url='https://www.trotta.es/autores/x/1/'), ISBN)

    def test_safe_hosts(self):
        self.assertEqual(book_url('978-84-9879-047-4'), 'https://www.trotta.es/libros/ficha/9788498790474/')
        self.assertEqual(media_url('https://www.trotta.es/static/img/portadas/x.png'), 'https://www.trotta.es/static/img/portadas/x.png')
        for url in ['http://www.trotta.es/a', 'https://www.trotta.es.evil.test/a', 'https://u:p@www.trotta.es/a']:
            with self.subTest(url=url), self.assertRaises(ValueError):
                safe_url(url)

    def test_author_profile_uses_header_only(self):
        url = 'https://www.trotta.es/autores/martin-heidegger/541/'
        profile = parse_author(response(AUTHOR, url), 'Martin Heidegger')
        self.assertEqual(profile['biography'], 'Filósofo alemán.')
        self.assertEqual(profile['portrait_url'], 'https://www.trotta.es/static/img/autores/heidegger.jpg')
        self.assertEqual(parse_author(response(AUTHOR, url), 'Otra Persona'), {})
        with self.assertRaises(ValueError):
            parse_author(response(AUTHOR, 'https://www.trotta.es/libros/x/1/'), 'Martin Heidegger')

    def test_mapping_and_writer_idempotence(self):
        mapping = {'publisher_text': 'TROTTA', 'script_key': 'trotta_v1'}
        self.assertEqual(matching_mapping([mapping], 'Trotta'), mapping)
        api = FakeAPI(); d = parse_book(response(), ISBN)
        book = write_onix(api, d); self.assertEqual(write_onix(api, d), book)
        self.assertEqual(api.data['books'][0]['identity_key'], 'publisher:trotta:' + ISBN)
        self.assertFalse(api.data['books'][0]['active'])


class TrottaSpiderTests(unittest.TestCase):
    def test_publisher_allowlist_and_direct_isbn_request(self):
        with self.assertRaises(ValueError):
            TrottaSpider(isbn=ISBN, publisher='ANAGRAMA')
        requests = started(attach(TrottaSpider(isbn=ISBN, publisher='TROTTA', title='SER Y TIEMPO TELA NE')))
        self.assertEqual([r.url for r in requests], ['https://www.trotta.es/libros/ficha/9788498790474/'])

    def test_missing_ficha_reports_404_and_transport_errors(self):
        spider = attach(TrottaSpider(isbn=ISBN))
        spider.failed(SimpleNamespace(value=SimpleNamespace(response=SimpleNamespace(status=404))))
        spider.crawler.stats.set_value.assert_called_with('extraction_error', 'Trotta no tiene una ficha publicada para este ISBN')
        spider.failed(SimpleNamespace(value=ValueError('network unavailable')))
        spider.crawler.stats.set_value.assert_called_with('extraction_error', 'network unavailable')

    def test_book_then_author_profiles(self):
        spider = attach(TrottaSpider(isbn=ISBN))
        request = list(spider.book(response()))[0]
        self.assertEqual(request.url, 'https://www.trotta.es/autores/martin-heidegger/541/')
        kwargs = request.cb_kwargs
        result = list(spider.author(response(AUTHOR, request.url), **kwargs))[0]
        self.assertEqual(result['authors'][0]['profile_status'], 'completed')
        self.assertEqual(result['author_profiles_version'], 1)
        kwargs['result']['authors'][0].pop('biography'); kwargs['result'].pop('author_profiles_version')
        result = list(spider.author(response(AUTHOR, request.url), kwargs['result'], 0))
        self.assertEqual(result[0]['authors'][0]['profile_status'], 'completed')
        failure = SimpleNamespace(request=SimpleNamespace(cb_kwargs={'result': {'authors': [{'name': 'X', 'url': request.url}]}, 'index': 0}))
        self.assertEqual(list(spider.author_failed(failure))[0]['authors'][0]['profile_status'], 'error')
        bad = list(spider.author(response(AUTHOR, 'https://www.trotta.es/libros/x/1/'), {'authors': [{'name': 'X', 'url': request.url}]}, 0))
        self.assertEqual(bad[0]['authors'][0]['profile_status'], 'error')
        other = list(spider.author(response(AUTHOR, request.url), {'authors': [{'name': 'Otra', 'url': request.url}]}, 0))
        self.assertEqual(other[0]['authors'][0]['profile_status'], 'partial')

    def test_wrong_isbn_records_error_unless_backfilling(self):
        spider = attach(TrottaSpider(isbn='9788413642574'))
        self.assertEqual(list(spider.book(response())), [])
        spider.crawler.stats.set_value.assert_called_with('extraction_error', 'La ficha impresa no coincide con el ISBN solicitado')
        spider.profile_input = 'profile.json'
        with self.assertRaises(ValueError):
            list(spider.book(response()))

    def test_profile_input_reuses_source_url_and_checks_isbn(self):
        with tempfile.TemporaryDirectory(dir=TEMP_ROOT) as directory:
            path = Path(directory) / 'profile.json'
            url = 'https://www.trotta.es/libros/ser-y-tiempo/9788498790474/'
            path.write_text(json.dumps({'isbn13': ISBN, 'source_url': url}))
            spider = attach(TrottaSpider(isbn=ISBN, profile_input=str(path)))
            self.assertEqual([r.url for r in started(spider)], [url])
            path.write_text(json.dumps({'isbn13': '9788413642574', 'source_url': url}))
            with self.assertRaisesRegex(ValueError, 'ISBN'):
                started(spider)
            path.write_text(json.dumps({'isbn13': ISBN, 'source_url': 'https://evil.test/x'}))
            with self.assertRaises(ValueError):
                started(spider)


if __name__ == '__main__':
    unittest.main()
