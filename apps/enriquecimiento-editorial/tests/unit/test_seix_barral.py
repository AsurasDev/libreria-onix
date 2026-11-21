import asyncio,json,subprocess,tempfile,unittest
from datetime import datetime,timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from protego import Protego
from scrapy.http import HtmlResponse
from enrichment.seix_barral import parse_book,publication_date,SeixBarralSpider,complete_synopsis,flight_records,dictionaries
from enrichment import seix_catalogue
from enrichment.seix_catalogue import safe_url,page_url,candidates,catalogue_entries,load_index,CATALOGUE,SeixCatalogueSpider
from enrichment.worker import matching_mapping
from enrichment.onix import write_onix
from test_enrichment import FakeAPI
URL='https://www.planetadelibros.com/libro-cosamala/458658'
HTML='''<div class="FichaLibro__fichaLibro__descripcion"><h1 class="FichaLibro__titulo">Cosamala</h1><ul><li><a href="/autor/alana-s-portero/000059415">Alana S. Portero</a></li></ul></div><div class="FichaLibro__fichaLibro__sinopsis__text"><article><p>Una historia <em>gótica</em>.</p><p>Andalucía...</p></article></div><table>'''+''.join('<tr class="FichaTecnica__row"><th>'+k+'</th><td>'+v+'</td></tr>' for k,v in [('ISBN','978-84-322-5143-6'),('Editorial','Seix Barral'),('Presentación','Rústica con solapas'),('Publicación','14 octubre 2026'),('Páginas','272'),('Colección','Biblioteca Breve')])+'''</table><img alt="Portada Cosamala" src="https://proassetspdlcom.cdnstatics2.com/usuaris/cover.webp"><div><img alt="Retrato de Alana S. Portero" src="https://proassetspdlcom.cdnstatics2.com/usuaris/author.webp"><div><h3 class="AutorBiografia__autor__bio__nombre"><a href="/autor/alana-s-portero/000059415">Alana S. Portero</a></h3><div class="AutorBiografia__autor__bio__descripcion"><p>Escritora <em>madrileña</em>.</p></div></div></div>'''
FULL='<p>Una historia <em>gótica</em>.</p><p>Andalucía, mujeres y memoria. 🕯️<br>Un final completo.</p>'
def flight(full=FULL,title='Cosamala',url=URL):
    stream='1:'+json.dumps({'libro':{'titulo':title,'url':url,'sinopsis':'$a'}})+'\na:T'+format(len(full.encode()),'x')+','+full
    return '<script>self.__next_f.push('+json.dumps([1,stream])+')</script>'
def response(body=None):return HtmlResponse(url=URL,body=(HTML+flight() if body is None else body).encode(),encoding='utf-8')
class SeixBarralTests(unittest.TestCase):
    def test_exact_physical_metadata_and_full_synopsis(self):
        d=parse_book(response(),'9788432251436');self.assertEqual(d['page_count'],272);self.assertEqual(d['publication_date'],'2026-10-14')
        self.assertIn('Un final completo.',d['synopsis']);self.assertIn('🕯️',d['synopsis']);self.assertNotIn('Andalucía...',d['synopsis'])
        self.assertEqual(d['authors'][0]['biography'],'Escritora madrileña.');self.assertEqual(d['authors'][0]['profile_status'],'completed')
        self.assertEqual(d['collections'],['Biblioteca Breve']);self.assertEqual(d['product_form'],'BC')
    def test_wrong_edition_rejected(self):
        with self.assertRaises(ValueError):parse_book(response(),'9788432242120')
    def test_other_publisher_rejected(self):
        with self.assertRaises(ValueError):parse_book(response((HTML+flight()).replace('<td>Seix Barral</td>','<td>Booket</td>')),'9788432251436')
    def test_ebook_rejected_even_matching_isbn(self):
        with self.assertRaises(ValueError):parse_book(response((HTML+flight()).replace('Rústica con solapas','eBook (Epub 3)')),'9788432251436')
    def test_related_book_flight_not_used(self):
        with self.assertRaises(ValueError):complete_synopsis(response(HTML+flight(title='Otro libro',url=URL+'/otro')),'Cosamala')
    def test_incomplete_flight_cannot_supply_full_synopsis(self):
        with self.assertRaises(ValueError):complete_synopsis(response(HTML+'<script>self.__next_f.push([1,"a:Tffff,partial"])</script>'),'Cosamala')
    def test_real_calendar_and_missing_dates(self):
        self.assertEqual(publication_date('29 de febrero de 2024'),'2024-02-29');self.assertIsNone(publication_date(''))
        with self.assertRaises(ValueError):publication_date('29 febrero 2023')
    def test_page_and_media_host_boundaries(self):
        self.assertEqual(safe_url('https://proassets.planetadelibros.com/a.jpg'),'https://proassets.planetadelibros.com/a.jpg')
        for u in ['http://www.planetadelibros.com/a','https://www.planetadelibros.com.evil.test/a','https://u:p@www.planetadelibros.com/a']:
            with self.assertRaises(ValueError):safe_url(u)
        with self.assertRaises(ValueError):page_url('https://proassetspdlcom.cdnstatics2.com/a')
    def test_index_candidates_reject_foreign_urls_and_prioritize_exact_title(self):
        rows=[{'title':'Cosamala especial','url':URL+'0'},{'title':'Cosamala','url':URL},{'title':'Cosamala','url':'https://evil.test/libro-cosamala/1'}]
        self.assertEqual(candidates(rows,'COSAMALA'),[URL,URL+'0'])
    def test_only_public_catalogue_json_book_entries(self):
        ld={'@type':'ItemList','itemListElement':[{'item':{'@type':'Book','name':'Cosamala','url':URL}},{'item':{'@type':'Book','name':'Otro','url':'https://evil.test/libro-otro/1'}}]}
        self.assertEqual(catalogue_entries(response('<script type="application/ld+json">'+json.dumps(ld)+'</script>')),[{'title':'Cosamala','url':URL}])
    def test_index_fallback_after_broken_cache(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache=Path(tmp)/'cache';seed=Path(tmp)/'seed';cache.write_text('{invalid');seed.write_text(json.dumps({'complete':True,'source_url':CATALOGUE,'entries':[{'title':'Cosamala','url':URL}]}))
            with patch('enrichment.seix_catalogue.CACHE',cache),patch('enrichment.seix_catalogue.BOOTSTRAP',seed):self.assertEqual(load_index()['entries'][0]['title'],'Cosamala')
    def test_mapping_and_idempotent_native_writer(self):
        m={'publisher_text':'SEIX BARRAL','script_key':'seix_barral_v1'};self.assertEqual(matching_mapping([m],'Seix Barral'),m)
        api=FakeAPI();d=parse_book(response(),'9788432251436');bid=write_onix(api,d);self.assertEqual(write_onix(api,d),bid)
        self.assertEqual(api.data['books'][0]['identity_key'],'publisher:seix_barral:9788432251436');self.assertFalse(api.data['books'][0]['active'])
    def test_catalogue_allowed_and_site_search_excluded_by_robots(self):
        robots=Protego.parse('User-agent: *\nDisallow: /*?textoBuscador=\nDisallow: /*&textoBuscador=')
        self.assertTrue(SeixBarralSpider.custom_settings['ROBOTSTXT_OBEY'])
        self.assertTrue(robots.can_fetch(CATALOGUE,'BookstoreBot'))
        self.assertFalse(robots.can_fetch('https://www.planetadelibros.com/?textoBuscador=Cosamala','BookstoreBot'))
    def test_truncated_celesa_title_still_requires_isbn_verification(self):
        rows=[{'title':'Miss Merkel. El caso de la canciller jubilada','url':URL}]
        self.assertEqual(candidates(rows,'MISS MERKEL EL CASO DE LA CANCILLER JUBILA'),[URL])
    def test_official_translator_field(self):
        html=(HTML+flight()).replace('</table>','<tr class="FichaTecnica__row"><th>Traductor</th><td>Javier Calvo Perales</td></tr></table>')
        d=parse_book(response(html),'9788432251436');self.assertEqual(d['translators'],[{'name':'Javier Calvo Perales'}])

    def test_flight_parser_ignores_malformed_rows_and_walks_nested_lists(self):
        stream='a:T1,🕯\n1:{broken'
        body=''.join([
            '<script>not a flight row</script>',
            '<script>self.__next_f.push(not-json)</script>',
            '<script>self.__next_f.push('+json.dumps([2,'ignored'])+')</script>',
            '<script>self.__next_f.push('+json.dumps([1,stream])+')</script>',
        ])
        records,texts=flight_records(response(body))
        self.assertEqual(records,[]);self.assertEqual(texts,{})
        walked=list(dictionaries([{'outer':[{'value':1}]}]))
        self.assertEqual([row for row in walked if 'value' in row],[{'value':1}])

    def test_synopsis_ignores_wrong_paths_and_unresolved_flight_text(self):
        visible=HTML.replace('Andalucía...','Andalucía completa.')
        wrong=flight(full=FULL,url='https://www.planetadelibros.com/libro-otro/1')
        unresolved=flight(full='$missing')
        self.assertIn('Andalucía completa.',complete_synopsis(response(visible+wrong+unresolved),'Cosamala'))

    def test_book_requires_title_and_handles_duplicate_partial_authors_without_cover(self):
        with self.assertRaisesRegex(ValueError,'título'):
            parse_book(response((HTML+flight()).replace('<h1 class="FichaLibro__titulo">Cosamala</h1>','')),'9788432251436')
        duplicate=HTML.replace('</ul>','<li><a href="/autor/alana-s-portero/000059415">Alana S. Portero</a></li></ul>')
        duplicate=duplicate.replace('>Alana S. Portero</a></h3>','>Otra autora</a></h3>')
        duplicate=duplicate.replace('alt="Portada Cosamala"','alt="Imagen interior"').replace('Rústica con solapas','Tapa dura')
        data=parse_book(response(duplicate+flight()),'9788432251436')
        self.assertEqual(len(data['authors']),1);self.assertEqual(data['authors'][0]['profile_status'],'partial')
        self.assertIsNone(data['cover_url']);self.assertEqual(data['product_form'],'BB')

    def test_catalogue_spider_starts_records_errors_and_paginates_valid_entries(self):
        spider=SeixCatalogueSpider()
        async def requests():return [request async for request in spider.start()]
        initial=asyncio.run(requests())
        self.assertEqual(initial[0].url,CATALOGUE);self.assertEqual(initial[0].callback,spider.catalogue)
        spider.error(SimpleNamespace(value=RuntimeError('publisher unavailable')));self.assertTrue(spider.failed)

        spider=SeixCatalogueSpider()
        ld={'@type':'ItemList','itemListElement':[{'item':{'@type':'Book','name':'Cosamala','url':URL}}]}
        body='<script type="application/ld+json">'+json.dumps(ld)+'</script><a href="/libros/p/3?editoriales=9">3</a>'
        first=HtmlResponse(url=CATALOGUE,body=body.encode(),encoding='utf-8')
        following=list(spider.catalogue(first))
        self.assertEqual(spider.entries[URL]['title'],'Cosamala');self.assertEqual(spider.pages,1);self.assertEqual(spider.total,3)
        self.assertEqual(len(following),1);self.assertIn('/libros/p/2?editoriales=9',following[0].url)

        empty=SeixCatalogueSpider()
        self.assertEqual(list(empty.catalogue(HtmlResponse(url=CATALOGUE,body=b'<html></html>',encoding='utf-8'))),[])
        self.assertTrue(empty.failed);self.assertEqual(empty.pages,0)

        excessive=SeixCatalogueSpider()
        too_many='<script type="application/ld+json">'+json.dumps(ld)+'</script><a href="/libros/p/101?editoriales=9">101</a>'
        self.assertEqual(list(excessive.catalogue(HtmlResponse(url=CATALOGUE,body=too_many.encode(),encoding='utf-8'))),[])
        self.assertTrue(excessive.failed)

    def test_catalogue_parsers_reject_malformed_rows_and_invalid_cache(self):
        with self.assertRaises(ValueError):seix_catalogue.book_url('https://www.planetadelibros.com/editorial/seix-barral/9')
        body='''<script type="application/ld+json">{broken</script>
        <script type="application/ld+json">[]</script>
        <script type="application/ld+json">{"@type":"ItemList","itemListElement":[{}, {"item":{"@type":"Thing"}}, {"item":{"@type":"Book","name":"Bad","url":"https://evil.test/libro-bad/1"}}]}</script>'''
        self.assertEqual(catalogue_entries(response(body)),[])
        self.assertEqual(candidates([None,{'title':'Unrelated','url':URL},{'title':'Cosamala'}],'Cosamala'),[])
        with tempfile.TemporaryDirectory() as tmp:
            cache=Path(tmp)/'cache';seed=Path(tmp)/'seed';cache.write_text('[]');seed.write_text('{}')
            with patch.object(seix_catalogue,'CACHE',cache),patch.object(seix_catalogue,'BOOTSTRAP',seed):self.assertIsNone(load_index())

    def test_catalogue_refresh_skips_fresh_cache_and_preserves_it_on_subprocess_failure(self):
        with patch.object(seix_catalogue,'_next_refresh',100),patch.object(seix_catalogue.time,'monotonic',return_value=10),patch.object(seix_catalogue,'load_index') as load:
            seix_catalogue.ensure_refresh()
        load.assert_not_called()
        fresh={'generated_at':datetime.now(timezone.utc).isoformat()}
        with patch.object(seix_catalogue,'_next_refresh',0),patch.object(seix_catalogue.time,'monotonic',side_effect=[10,10]),patch.object(seix_catalogue,'load_index',return_value=fresh),patch.object(seix_catalogue.threading,'Thread') as thread:
            seix_catalogue.ensure_refresh()
        thread.assert_not_called()

        class ImmediateThread:
            def __init__(self,target,daemon):self.target=target;self.daemon=daemon
            def start(self):self.target()
        stale={'generated_at':'2000-01-01T00:00:00+00:00'}
        with patch.object(seix_catalogue,'_next_refresh',0),patch.object(seix_catalogue.time,'monotonic',side_effect=[20,20]),patch.object(seix_catalogue,'load_index',return_value=stale),patch.object(seix_catalogue.threading,'Thread',ImmediateThread),patch.object(seix_catalogue.subprocess,'run',side_effect=subprocess.SubprocessError('offline')),patch('builtins.print') as output:
            seix_catalogue.ensure_refresh()
        payload=json.loads(output.call_args.args[0]);self.assertEqual(payload['catalogue_refresh'],'failed');self.assertTrue(payload['previous_index_preserved'])
