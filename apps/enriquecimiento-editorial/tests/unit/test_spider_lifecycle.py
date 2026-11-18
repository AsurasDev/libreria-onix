import asyncio
import copy
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from scrapy.http import HtmlResponse
from enrichment import acantilado, anagrama, asteroide, impedimenta, periferica, seix_barral

ISBN = '9788433980830'
TEMP_ROOT = Path(__file__).resolve().parents[4] / '.local-quality/unit-test-temp'
TEMP_ROOT.mkdir(parents=True, exist_ok=True)


def started(spider):
    async def collect():
        return [request async for request in spider.start()]
    return asyncio.run(collect())


class SpiderLifecycleTests(unittest.TestCase):
    def attach(self, spider):
        spider.crawler = SimpleNamespace(stats=Mock())
        return spider

    def test_publisher_allowlists_and_initial_requests(self):
        for module, cls, publisher, title in [
            (anagrama, anagrama.AnagramaSpider, 'ANAGRAMA', None),
            (asteroide, asteroide.AsteroideSpider, 'LIBROS DEL ASTEROIDE', 'Libro'),
            (acantilado, acantilado.AcantiladoSpider, 'ACANTILADO', None),
            (periferica, periferica.PerifericaSpider, 'PERIFERICA', 'Libro'),
            (impedimenta, impedimenta.ImpedimentaSpider, 'IMPEDIMENTA', 'Libro'),
            (seix_barral, seix_barral.SeixBarralSpider, 'SEIX BARRAL', 'Libro'),
        ]:
            with self.subTest(publisher=publisher):
                with self.assertRaises(ValueError):
                    cls(isbn=ISBN, publisher='Untrusted Publisher')
                options = {'title': title} if title else {}
                spider = self.attach(cls(isbn=ISBN, publisher=publisher, **options))
                with patch.object(seix_barral, 'load_index', return_value=None):
                    requests = started(spider)
                self.assertEqual(len(requests), 1)
                self.assertTrue(requests[0].url.startswith('https://'))
                spider.failed(SimpleNamespace(value=ValueError('network unavailable')))
                spider.crawler.stats.set_value.assert_called_with('extraction_error', 'network unavailable')

    def test_profile_input_preserves_isbn_and_avoids_search(self):
        for module, cls, url in [
            (anagrama, anagrama.AnagramaSpider, 'https://www.anagrama-ed.es/libro/panorama/x/9788433980830/x'),
            (asteroide, asteroide.AsteroideSpider, 'https://librosdelasteroide.com/libro/example'),
            (acantilado, acantilado.AcantiladoSpider, 'https://www.acantilado.es/catalogo/example/'),
            (periferica, periferica.PerifericaSpider, 'https://editorialperiferica.com/libros/example/'),
            (impedimenta, impedimenta.ImpedimentaSpider, 'https://impedimenta.es/producto/example/'),
            (seix_barral, seix_barral.SeixBarralSpider, 'https://www.planetadelibros.com/libro-example/123'),
        ]:
            with self.subTest(module=module.__name__), tempfile.TemporaryDirectory(dir=TEMP_ROOT) as directory:
                path = Path(directory) / 'profile.json'
                data = {'isbn13': ISBN, 'source_url': url, 'authors': []}
                path.write_text(json.dumps(data))
                spider = self.attach(cls(isbn=ISBN, profile_input=str(path)))
                result = started(spider)
                self.assertEqual(len(result), 1)
                if module in (anagrama, asteroide):
                    self.assertEqual(result[0]['author_profiles_version'], 1)
                else:
                    self.assertEqual(result[0].url, url)
                path.write_text(json.dumps({**data, 'isbn13': '9788433950819'}))
                with self.assertRaisesRegex(ValueError, 'ISBN'):
                    started(spider)

    def test_missing_titles_are_rejected_before_requesting_external_pages(self):
        for cls in [periferica.PerifericaSpider, impedimenta.ImpedimentaSpider, seix_barral.SeixBarralSpider]:
            with self.subTest(spider=cls.__name__), self.assertRaises(ValueError):
                started(cls(isbn=ISBN))

    def test_book_callbacks_publish_validated_data_and_handle_missing_candidates(self):
        for module, cls, url in [
            (asteroide, asteroide.AsteroideSpider, 'https://librosdelasteroide.com/libro/example'),
            (acantilado, acantilado.AcantiladoSpider, 'https://www.acantilado.es/catalogo/example/'),
            (periferica, periferica.PerifericaSpider, 'https://editorialperiferica.com/libros/example/'),
            (impedimenta, impedimenta.ImpedimentaSpider, 'https://impedimenta.es/producto/example/'),
            (seix_barral, seix_barral.SeixBarralSpider, 'https://www.planetadelibros.com/libro-example/123'),
        ]:
            with self.subTest(module=module.__name__):
                spider = self.attach(cls(isbn=ISBN)); spider.candidates = []
                response = HtmlResponse(url=url, body=b'<html></html>', encoding='utf-8')
                data = {'isbn13': ISBN, 'authors': []}
                with patch.object(module, 'parse_book', return_value=copy.deepcopy(data)):
                    self.assertEqual(list(spider.book(response))[0]['isbn13'], ISBN)
                with patch.object(module, 'parse_book', side_effect=ValueError('wrong ISBN')):
                    self.assertEqual(list(spider.book(response)), [])
                    spider.crawler.stats.set_value.assert_called()
                    if module is not asteroide:
                        spider.profile_input = 'profile.json'
                        with self.assertRaises(ValueError):
                            list(spider.book(response))
                spider.candidates = [url]
                self.assertEqual(list(spider.book_failed(None))[0].url, url)

    def test_anagrama_search_requires_one_matching_isbn(self):
        spider = self.attach(anagrama.AnagramaSpider(isbn=ISBN))
        for rows, expected in [([], 0), ([{'tipo': 'libro', 'slug': '/libro/x/' + ISBN + '/x'}], 1)]:
            response = Mock(json=lambda: {'results': rows})
            self.assertEqual(len(list(spider.search(response))), expected)
        response = HtmlResponse(url='https://www.anagrama-ed.es/libro/x', body=b'', encoding='utf-8')
        with patch.object(anagrama, 'parse_book', side_effect=ValueError('invalid ISBN')):
            self.assertEqual(list(spider.book(response, {})), [])
        with patch.object(anagrama, 'parse_book', return_value={'title': 'Book', 'authors': []}):
            result = list(spider.book(response, {'subtitulo': 'Subtitle'}))[0]
            self.assertEqual(result['subtitle'], 'Subtitle')
            self.assertEqual(result['video_extraction_version'], 1)

    def test_anagrama_author_and_video_failures_preserve_the_book(self):
        spider = self.attach(anagrama.AnagramaSpider(isbn=ISBN))
        result = {'authors': [{'name': 'Author', 'url': 'https://www.anagrama-ed.es/autor/author'}], 'videos': []}
        request = list(spider.next_author(result, 0))[0]
        self.assertEqual(request.cb_kwargs['index'], 0)
        with patch.object(anagrama, 'parse_author', return_value={'profile_status': 'completed'}):
            self.assertEqual(list(spider.author(Mock(), result, 0))[0]['authors'][0]['profile_status'], 'completed')
        with patch.object(anagrama, 'parse_author', side_effect=ValueError('bad author page')):
            self.assertEqual(list(spider.author(Mock(), result, 0))[0]['authors'][0]['profile_status'], 'error')
        failure = SimpleNamespace(value=ValueError('author unavailable'), request=SimpleNamespace(cb_kwargs={'result': result, 'index': 0}))
        self.assertEqual(list(spider.author_failed(failure))[0]['authors'][0]['profile_status'], 'error')
        result = {'authors': [{'name': 'Author', 'url': 'https://www.anagrama-ed.es/libro/not-an-author'}], 'videos': []}
        self.assertEqual(list(spider.next_author(result, 0))[0]['authors'][0]['profile_status'], 'partial')
        result = {'authors': [], 'videos': []}
        pages = ['https://www.anagrama-ed.es/video/example']
        self.assertEqual(list(spider.next_video(result, pages, 0))[0].url, pages[0])
        with patch.object(anagrama, 'parse_video', return_value=[{'url': 'https://youtu.be/example'}]):
            self.assertEqual(len(list(spider.video(Mock(), result, pages, 0))[0]['videos']), 1)
        with patch.object(anagrama, 'parse_video', side_effect=ValueError('bad video')):
            self.assertIn('bad video', list(spider.video(Mock(), result, pages, 0))[0]['video_warnings'])
        failure = SimpleNamespace(request=SimpleNamespace(cb_kwargs={'result': result, 'pages': pages, 'index': 0}))
        self.assertTrue(list(spider.video_failed(failure))[0]['video_warnings'])

    def test_author_callbacks_keep_mismatches_partial_and_transport_errors_explicit(self):
        for module, cls, url, markup in [
            (asteroide, asteroide.AsteroideSpider, 'https://librosdelasteroide.com/autor/example', '<section><h1>Author</h1><p>Biography</p><img src="/authors/photo.jpg"></section>'),
            (acantilado, acantilado.AcantiladoSpider, 'https://www.acantilado.es/persona/example/', '<h1 class="page-title">Author</h1><main><div class="summary"><p>Biography</p></div><div class="images"><img src="/photo.jpg"></div></main>'),
        ]:
            with self.subTest(module=module.__name__):
                spider = self.attach(cls(isbn=ISBN))
                result = {'authors': [{'name': 'Author', 'url': url}]}
                self.assertEqual(list(spider.next_author(result, 0))[0].url, url)
                response = HtmlResponse(url=url, body=markup.encode(), encoding='utf-8')
                self.assertEqual(list(spider.author(response, result, 0))[0]['authors'][0]['profile_status'], 'completed')
                result = {'authors': [{'name': 'Different', 'url': url}]}
                self.assertEqual(list(spider.author(response, result, 0))[0]['authors'][0]['profile_status'], 'partial')
                failure = SimpleNamespace(request=SimpleNamespace(cb_kwargs={'result': result, 'index': 0}))
                self.assertEqual(list(spider.author_failed(failure))[0]['authors'][0]['profile_status'], 'error')
