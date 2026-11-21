import unittest
from scrapy.http import HtmlResponse
from enrichment.anagrama import canonical_video_url,video_urls,linked_video_pages,parse_video,AnagramaSpider
from enrichment.onix import write_videos
from test_enrichment import FakeAPI

def response(body,url='https://www.anagrama-ed.es/video/test-1'):
    return HtmlResponse(url=url,body=body.encode(),encoding='utf-8')

class Videos(unittest.TestCase):
    def test_video_url_normalization(self):
        expected='https://www.youtube.com/watch?v=XIaLiGkTJqU'
        for url in ['https://youtu.be/XIaLiGkTJqU','https://www.youtube.com/shorts/XIaLiGkTJqU','https://www.youtube-nocookie.com/watch?v=XIaLiGkTJqU&autoplay=1','https://www.youtube.com/embed/XIaLiGkTJqU']:
            self.assertEqual(canonical_video_url(url),expected)
        self.assertEqual(canonical_video_url('https://player.vimeo.com/video/123456'),'https://vimeo.com/123456')
        self.assertEqual(canonical_video_url('https://vimeo.com/654321'),'https://vimeo.com/654321')
        self.assertIsNone(canonical_video_url('https://vimeo.com/channels/staffpicks'))
        self.assertEqual(canonical_video_url('https://cms.anagrama-ed.es/media/trailer.mp4#autoplay'),'https://cms.anagrama-ed.es/media/trailer.mp4')
        for url in ['javascript:alert(1)','http://youtube.com/watch?v=XIaLiGkTJqU','https://youtube.com.evil.test/embed/XIaLiGkTJqU','https://youtube.com@evil.test/embed/XIaLiGkTJqU','https://youtube.com/user/EditorialAnagrama',None]:
            self.assertIsNone(canonical_video_url(url))
    def test_json_ld_videos_ignore_malformed_nodes_and_deduplicate_urls(self):
        graph={'@graph':[{'@type':'VideoObject','embedUrl':'https://youtu.be/XIaLiGkTJqU'},{'@type':'Thing'}]}
        r=response('<script type="application/ld+json">{broken</script><script type="application/ld+json">'+__import__('json').dumps(graph)+'</script><iframe src="https://www.youtube.com/embed/XIaLiGkTJqU"></iframe>')
        self.assertEqual(video_urls(r),['https://www.youtube.com/watch?v=XIaLiGkTJqU'])
    def test_links_are_deduplicated_and_scoped_to_book(self):
        r=response('<header><a href="/video/unrelated">Footer</a></header><main><a href="/libro/not-video">Libro</a><a href="/video/book-1?autoplay=true">Play</a><a href="/video/book-1">Título</a><a href="https://evil.test/video/book-1">No</a></main>')
        self.assertEqual(linked_video_pages(r),['https://www.anagrama-ed.es/video/book-1'])
    def test_og_video_extraction_and_classification(self):
        r=response('<h1>Andrea Abreu habla de Pajaritos preñados</h1><meta property="og:video" content="https://www.youtube-nocookie.com/watch?v=XIaLiGkTJqU&amp;autoplay=1">')
        self.assertEqual(parse_video(r),[{'url':'https://www.youtube.com/watch?v=XIaLiGkTJqU','caption':'Andrea Abreu habla de Pajaritos preñados','content_type':'11'}])
        self.assertEqual(parse_video(response('<h1>Booktrailer del libro</h1><iframe src="https://www.youtube.com/embed/XIaLiGkTJqU"></iframe>'))[0]['content_type'],'26')
        with self.assertRaises(ValueError):parse_video(response('<h1>Video</h1>',url='https://www.anagrama-ed.es/libro/not-video'))
    def test_writer_is_idempotent_and_preserves_curated_caption(self):
        api=FakeAPI();videos=[{'url':'https://www.youtube.com/watch?v=XIaLiGkTJqU','caption':'Video editorial','content_type':'11'}]
        write_videos(api,'book',videos);api.data['supporting_resources'][0]['caption']='Revisado'
        write_videos(api,'book',videos+videos)
        self.assertEqual(len(api.data['supporting_resources']),1)
        row=api.data['supporting_resources'][0];self.assertEqual(row['resource_mode'],'05');self.assertEqual(row['resource_format'],'01');self.assertEqual(row['caption'],'Revisado');self.assertNotIn('file_id',row)
    def test_missing_or_invalid_video_does_not_create_resources(self):
        api=FakeAPI();write_videos(api,'book',[{'url':'https://evil.test/x'}]);self.assertEqual(api.data,{})
    def test_empty_video_list_continues_to_author_enrichment(self):
        spider=AnagramaSpider(isbn='9788433950819')
        rows=list(spider.next_video({'videos':[],'authors':[]},[],0));self.assertEqual(rows[0]['video_extraction_version'],1)
