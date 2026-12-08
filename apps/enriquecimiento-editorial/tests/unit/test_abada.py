import asyncio
import html
import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch
from scrapy.http import HtmlResponse
from enrichment import abada, worker
from enrichment.abada import (parse_book, safe_url, book_url, page_url, catalogue_entries, page_count,
                              provision_abada_mapping,
                              candidates, AbadaSpider, CATALOGUE)
from enrichment.worker import matching_mapping, apply_supplier_date
from enrichment.onix import write_onix
from enrichment.media_urls import safe_url as media_url
from test_enrichment import FakeAPI
from test_spider_lifecycle import TEMP_ROOT

ISBN = '9788417301002'
URL = 'https://abadaeditores.com/filosofia/377-la-filosofia-de-el-capital.html'
PRODUCT = {'is_virtual': '0', 'description': '<p>Primer <em>párrafo</em>.</p><p>Segundo párrafo.</p>',
           'description_short': '<p>Una línea.</p>',
           'cover': {'bySize': {'superlarge_default': {'url': 'https://abadaeditores.com/304-superlarge_default/la-filosofia-de-el-capital.jpg'}}}}


class AbadaProvisioningTests(unittest.TestCase):
    def test_creates_and_rechecks_the_mapping_only_once(self):
        api = FakeAPI()
        provision_abada_mapping(api)
        provision_abada_mapping(api)
        rows = api.data['publisher_extractors']
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['publisher_text'], 'ABADA')
        self.assertEqual(rows[0]['script_key'], 'abada_v1')
        self.assertIs(rows[0]['enabled'], True)

    def test_accepts_an_existing_sqlite_boolean_without_writing(self):
        api = Mock()
        api.rows.return_value = [{'publisher_text': 'ABADA', 'script_key': 'abada_v1', 'enabled': 1}]
        provision_abada_mapping(api)
        api.ensure.assert_not_called()

    def test_conflicts_are_reported_without_writing(self):
        active = {'publisher_text': 'ABADA', 'script_key': 'abada_v1', 'enabled': True}
        for rows in ([active, {**active, 'publisher_text': ' ábada '}],
                     [{**active, 'enabled': False}],
                     [{**active, 'script_key': 'trotta_v1'}]):
            with self.subTest(rows=rows):
                api = Mock()
                api.rows.return_value = rows
                with self.assertRaises(ValueError):
                    provision_abada_mapping(api)
                api.ensure.assert_not_called()

    def test_command_uses_the_deploy_token_and_reports_failures(self):
        with patch('sys.argv', ['abada', '--provision']), patch.dict('os.environ', {}, clear=True):
            with patch('sys.stderr'), self.assertRaises(SystemExit) as missing:
                abada.main()
            self.assertEqual(missing.exception.code, 2)

            with patch.dict('os.environ', {
                'DIRECTUS_URL': 'http://directus.test',
                'ABADA_DEPLOY_DIRECTUS_TOKEN': 'qa-deploy-token',
            }), patch('enrichment.abada.Directus', return_value=FakeAPI()) as client:
                with patch('sys.stdout'):
                    self.assertEqual(abada.main(), 0)
                client.assert_called_once_with(url='http://directus.test', token='qa-deploy-token')
                client.return_value.data['publisher_extractors'][0]['enabled'] = False
                with patch('sys.stderr'):
                    self.assertEqual(abada.main(), 1)


def page(product=PRODUCT, features=(('Páginas', '304'), ('Formato', '14 x 20 cm.'), ('ISBN', '978-84-17301-00-2')),
         title='La filosofía de "El capital"'):
    sheet = ''.join(f'<dl class="data-sheet flex_container"><dt class="name">{k}</dt><dd class="value flex_child">{v}</dd></dl>' for k, v in features)
    return f'''<meta property="og:image" content="https://abadaeditores.com/304-medium_default/x.jpg">
<div id="product-details" data-product="{html.escape(json.dumps(product))}"></div>
<h1 class="product_name ">{title}</h1>
<div class="product-manufacturer pro_extra_info"><span>Autor:</span><div><a itemprop="brand" href="https://abadaeditores.com/brand/230-felipe-martinez-marzoa">
  Felipe  Martínez Marzoa </a></div></div>
<section class="product-features">{sheet}</section>'''


LISTING = '''<div class=" ajax_block_product js-product-miniature"><a href="https://abadaeditores.com/filosofia/377-la-filosofia-de-el-capital.html" title="La filosofía de &quot;El capital&quot;" class="product_img_link "></a></div>
<div class=" ajax_block_product js-product-miniature"><a href="https://abadaeditores.com/filosofia/447-calle-de-direccion-unica.html" title="Calle de dirección única" class="product_img_link "></a></div>
<div class=" ajax_block_product js-product-miniature"><a href="https://evil.test/filosofia/1-x.html" title="Fuera" class="product_img_link "></a></div>
<div class=" ajax_block_product js-product-miniature"><a href="https://abadaeditores.com/carrito" title="Carrito" class="product_img_link "></a></div>
<a href="https://abadaeditores.com/2-inicio?page=2">2</a><a href="https://abadaeditores.com/2-inicio?page=7">7</a>
<a href="https://abadaeditores.com/2-inicio?order=product.name.asc">orden</a>'''


def response(body=None, url=URL):
    return HtmlResponse(url=url, body=(page() if body is None else body).encode(), encoding='utf-8')


def attach(spider):
    spider.crawler = SimpleNamespace(stats=Mock())
    return spider


def started(spider):
    async def collect():
        return [request async for request in spider.start()]
    return asyncio.run(collect())


class AbadaParserTests(unittest.TestCase):
    def test_physical_book(self):
        d = parse_book(response(), ISBN)
        self.assertEqual(d['title'], 'La filosofía de "El capital"')
        self.assertEqual(d['authors'], [{'name': 'Felipe Martínez Marzoa', 'url': 'https://abadaeditores.com/brand/230-felipe-martinez-marzoa',
                                         'source_url': URL, 'profile_status': 'partial'}])
        self.assertEqual((d['page_count'], d['product_form'], d['publication_date']), (304, 'BC', None))
        self.assertEqual(d['cover_url'], 'https://abadaeditores.com/304-superlarge_default/la-filosofia-de-el-capital.jpg')
        self.assertEqual(d['synopsis'], 'Primer párrafo.\n\nSegundo párrafo.')
        self.assertEqual((d['publisher_key'], d['publisher'], d['author_profiles_version']), ('abada', 'Abada Editores', 1))

    def test_short_description_cover_fallback_and_hardcover(self):
        product = {'is_virtual': '0', 'description': '<p></p>', 'description_short': 'Solo texto breve.'}
        features = (('Páginas', 'xx'), ('Formato', '16,5 x 23,5'), ('Formato', 'Tapa Dura'), ('ISBN', '978-84-17301-00-2'))
        d = parse_book(response(page(product, features)), ISBN)
        self.assertEqual(d['synopsis'], 'Solo texto breve.')
        self.assertEqual((d['product_form'], d['page_count']), ('BB', None))
        self.assertEqual(d['cover_url'], 'https://abadaeditores.com/304-medium_default/x.jpg')
        broken = page().replace('data-product="', 'data-product="{', 1)
        self.assertEqual(parse_book(response(broken), ISBN)['synopsis'], '')

    def test_other_isbn_virtual_missing_title_or_bad_url_rejected(self):
        with self.assertRaisesRegex(ValueError, 'ISBN'):
            parse_book(response(), '9788415289302')
        with self.assertRaisesRegex(ValueError, 'ISBN'):
            parse_book(response(page(features=(('Páginas', '304'),))), ISBN)
        with self.assertRaisesRegex(ValueError, 'ISBN'):
            parse_book(response(page(features=(('ISBN', 'sin ISBN'),))), ISBN)
        with self.assertRaisesRegex(ValueError, 'ISBN'):
            parse_book(response(page(features=(('ISBN', '978-84-17301-00-2'), ('ISBN', '978-84-17301-00-2')))), ISBN)
        with self.assertRaisesRegex(ValueError, 'papel'):
            parse_book(response(page({**PRODUCT, 'is_virtual': '1'})), ISBN)
        with self.assertRaisesRegex(ValueError, 'título'):
            parse_book(response(page(title='')), ISBN)
        with self.assertRaisesRegex(ValueError, 'ficha'):
            parse_book(response(url='https://abadaeditores.com/brand/230-x'), ISBN)

    def test_safe_hosts(self):
        self.assertEqual(book_url(URL), URL)
        self.assertEqual(page_url(1), CATALOGUE)
        self.assertEqual(page_url(3), CATALOGUE + '?page=3')
        self.assertEqual(media_url('https://abadaeditores.com/304-superlarge_default/x.jpg'), 'https://abadaeditores.com/304-superlarge_default/x.jpg')
        for url in ['http://abadaeditores.com/a', 'https://abadaeditores.com.evil.test/a', 'https://u:p@abadaeditores.com/a']:
            with self.subTest(url=url), self.assertRaises(ValueError):
                safe_url(url)

    def test_catalogue_and_title_candidates(self):
        listing = response(LISTING, CATALOGUE)
        entries = catalogue_entries(listing)
        self.assertEqual([e['url'] for e in entries], [URL, 'https://abadaeditores.com/filosofia/447-calle-de-direccion-unica.html'])
        self.assertEqual(page_count(listing), 7)
        self.assertEqual(page_count(response('<p>sin paginación</p>', CATALOGUE)), 1)
        self.assertEqual(candidates(entries, 'FILOSOFIA DE EL CAPITAL,LA'), [URL])
        self.assertEqual(candidates(entries, 'CALLE DE DIRECCION UNICA'), ['https://abadaeditores.com/filosofia/447-calle-de-direccion-unica.html'])
        self.assertEqual(candidates(entries, 'ODISEA'), [])

    def test_mapping_date_fallback_and_writer_idempotence(self):
        mapping = {'publisher_text': 'ABADA', 'script_key': 'abada_v1'}
        self.assertEqual(matching_mapping([mapping], 'Abada'), mapping)
        d = parse_book(response(), ISBN)
        row = {'publisher': 'ABADA', 'isbn13': ISBN, 'erp_import': 'batch',
               'source_metadata': {'EDITORIAL': 'ABADA', 'EAN': ISBN, 'FECHA_EDICION': '10-03-2018'}}
        apply_supplier_date(d, row)
        self.assertEqual((d['publication_date'], d['publication_date_precision']), ('2018-03-10', 'day'))
        d['publication_date'] = None; row['source_metadata']['FECHA_EDICION'] = '20-10-0101'
        apply_supplier_date(d, row); self.assertIsNone(d['publication_date'])
        api = FakeAPI()
        book = write_onix(api, d); self.assertEqual(write_onix(api, d), book)
        self.assertEqual(api.data['books'][0]['identity_key'], 'publisher:abada:' + ISBN)
        self.assertFalse(api.data['books'][0]['active'])

    def test_worker_creates_drafts_for_existing_abada_pendings(self):
        for isbn, source_title, title in (
            ('9791387521165', 'LA ODISEA', 'La Odisea'),
            ('9791387521493', 'LOS ANGELES DE LA HISTORIA', 'Los ángeles de la historia'),
        ):
            with self.subTest(isbn=isbn):
                api = FakeAPI()
                pending = {
                    'id': f'pending-{isbn}', 'isbn13': isbn, 'publisher': 'ABADA',
                    'source_title': source_title, 'extraction_status': 'pending',
                }
                api.data['pending_books'] = [pending]
                api.data['publisher_extractors'] = [{'publisher_text': 'ABADA', 'script_key': 'abada_v1'}]

                # Replay a fixture instead of running an external editorial request.
                def spawn(command, **kwargs):
                    self.assertEqual(command[2:-2], [
                        'enrichment.scrape', '--publisher', 'ABADA', '--isbn', isbn,
                        '--title', source_title,
                    ])
                    data = parse_book(response(page(features=(('ISBN', isbn),), title=title)), isbn)
                    Path(command[-1]).write_text(json.dumps(data), encoding='utf-8')
                    return SimpleNamespace(poll=lambda: 0, returncode=0)

                with (patch.object(worker, 'Directus', return_value=api),
                      patch.object(worker, 'interrupted_records'), patch.object(worker.signal, 'signal'),
                      patch.object(worker, 'STOP', False), patch.object(worker.subprocess, 'Popen', side_effect=spawn),
                      patch('sys.argv', ['worker', '--once']), patch.dict('os.environ', {'AUTO_APPROVE_METADATA': '0'}),
                      patch('builtins.print')):
                    self.assertEqual(worker.main(), 0)

                book, = api.data['books']
                self.assertEqual((book['isbn13'], book['title'], book['catalog_status']), (isbn, title, 'draft'))
                self.assertFalse(book['active'])
                self.assertEqual(pending['extraction_status'], 'completed')
                self.assertEqual(pending['book_id'], book['id'])
                self.assertEqual(api.data['book_extraction_runs'][0]['script_key'], 'abada_v1')


class AbadaSpiderTests(unittest.TestCase):
    def test_publisher_allowlist_and_title_required(self):
        with self.assertRaises(ValueError):
            AbadaSpider(isbn=ISBN, publisher='ANAGRAMA')
        with self.assertRaisesRegex(ValueError, 'título'):
            started(attach(AbadaSpider(isbn=ISBN)))
        requests = started(attach(AbadaSpider(isbn=ISBN, publisher='ABADA EDITORES', title='FILOSOFIA DE EL CAPITAL,LA')))
        self.assertEqual([r.url for r in requests], [CATALOGUE])

    def test_walks_every_catalogue_page_then_verifies_candidates(self):
        spider = attach(AbadaSpider(isbn=ISBN, title='FILOSOFIA DE EL CAPITAL,LA'))
        first = list(spider.catalogue(response(LISTING, CATALOGUE)))
        self.assertEqual([r.url for r in first], [page_url(2)])
        for number in range(2, 7):
            self.assertEqual([r.url for r in spider.catalogue(response(LISTING, page_url(number)))], [page_url(number + 1)])
        last = list(spider.catalogue(response(LISTING, page_url(7))))
        self.assertEqual([r.url for r in last], [URL])
        self.assertEqual(list(spider.book(response()))[0]['isbn13'], ISBN)

    def test_wrong_candidates_fall_through_to_an_explicit_error(self):
        spider = attach(AbadaSpider(isbn='9788415289302', title='FILOSOFIA DE EL CAPITAL,LA'))
        spider.candidates = []
        self.assertEqual(list(spider.book(response())), [])
        spider.crawler.stats.set_value.assert_called_with('extraction_error', 'No se encontró una ficha de Abada con el ISBN impreso solicitado')
        spider.candidates = [URL]
        self.assertEqual([r.url for r in spider.book_failed(SimpleNamespace())], [URL])

    def test_empty_or_oversized_catalogue_and_transport_errors(self):
        spider = attach(AbadaSpider(isbn=ISBN, title='X'))
        self.assertEqual(list(spider.catalogue(response('<p>vacío</p>', CATALOGUE))), [])
        spider.crawler.stats.set_value.assert_called_with('extraction_error', 'El catálogo de Abada no devolvió libros')
        huge = LISTING.replace('page=7', 'page=99')
        self.assertEqual(list(spider.catalogue(response(huge, CATALOGUE))), [])
        spider.crawler.stats.set_value.assert_called_with('extraction_error', 'El catálogo de Abada tiene más páginas de las previstas')
        spider.failed(SimpleNamespace(value=ValueError('network unavailable')))
        spider.crawler.stats.set_value.assert_called_with('extraction_error', 'network unavailable')

    def test_profile_input_reuses_source_url_and_checks_isbn(self):
        with tempfile.TemporaryDirectory(dir=TEMP_ROOT) as directory:
            path = Path(directory) / 'profile.json'
            path.write_text(json.dumps({'isbn13': ISBN, 'source_url': URL}))
            spider = attach(AbadaSpider(isbn=ISBN, profile_input=str(path)))
            self.assertEqual([r.url for r in started(spider)], [URL])
            with self.assertRaises(ValueError):
                list(AbadaSpider.book(attach(AbadaSpider(isbn='9788415289302', profile_input=str(path))), response()))
            path.write_text(json.dumps({'isbn13': '9788415289302', 'source_url': URL}))
            with self.assertRaisesRegex(ValueError, 'ISBN'):
                started(spider)
            path.write_text(json.dumps({'isbn13': ISBN, 'source_url': 'https://evil.test/x'}))
            with self.assertRaises(ValueError):
                started(spider)


if __name__ == '__main__':
    unittest.main()
