"""Official Impedimenta catalogue; title search followed by exact physical ISBN."""
import json
import re
from pathlib import Path
from urllib.parse import urlencode,urlparse
import scrapy
from .anagrama import isbn13,normalize,safe_url as validate_url,paragraph_text,video_urls,AnagramaSpider
from .periferica import search_terms
HOME='https://impedimenta.es'
HOSTS={'impedimenta.es','www.impedimenta.es'}
def safe_url(url):return validate_url(url,HOSTS)
def person_name(value):
    parts=value.split(',',1)
    return (parts[1].strip()+' '+parts[0].strip()) if len(parts)==2 else value

def parse_book(response,expected):
    safe_url(response.url);fields={}
    # The paper table alternates one label cell and one value cell. Never inspect
    # ebook/audio tables or unrelated review text for the edition identifier.
    paper=None
    for column in response.css('#main-content .et_pb_column'):
        if any(normalize(paragraph_text(p))=='VERSION PAPEL' for p in column.css('.et_pb_text_inner > p')):
            paper=column;break
    if paper is None:raise ValueError('No se encontró la ficha de papel')
    cells=paper.css('table td')
    if len(cells)%2:raise ValueError('La ficha técnica está incompleta')
    for i in range(0,len(cells),2):fields[normalize(paragraph_text(cells[i]))]=paragraph_text(cells[i+1])
    if isbn13(fields.get('ISBN',''))!=isbn13(expected):raise ValueError('La ficha impresa no coincide con el ISBN solicitado')
    title=' '.join(paragraph_text(response.css('.et_pb_wc_title h1')).split())
    if not title:raise ValueError('Falta el título editorial')
    authors=[]
    for image in response.css('img.foto-autor'):
        block=image.xpath('../../..');link=block.css('h2 a[href]')
        if not link:continue
        name=person_name(paragraph_text(link));url=safe_url(response.urljoin(link.attrib['href']))
        if any(a['url']==url for a in authors):continue
        biography=paragraph_text(block.css('span#collapse'))
        person={'name':name,'url':url,'source_url':response.url,'profile_status':'completed' if biography else 'partial'}
        if biography:person['biography']=biography
        portrait=image.attrib.get('data-src') or image.attrib.get('src')
        if portrait:person['portrait_url']=safe_url(response.urljoin(portrait))
        authors.append(person)
    cover=None
    for link in paper.css('a[href]'):
        if normalize(paragraph_text(link))=='CUBIERTA DEL LIBRO':cover=safe_url(response.urljoin(link.attrib['href']))
    if not cover:
        image=paper.css('img::attr(src)').get()
        if image:cover=safe_url(response.urljoin(image))
    translators=[]
    for node in response.css('.et_pb_row_0_tb_body .et_pb_text_inner > p'):
        text=paragraph_text(node)
        if normalize(text).startswith('TRADUCCION DE '):translators.append({'name':text[len('Traducción de '):].strip()})
    synopsis=[]
    for p in response.css('.et_pb_wc_description p,.et-dynamic-content-woo--product_description p'):
        text=paragraph_text(p)
        if text and text not in synopsis:synopsis.append(text)
    pages=fields.get('PAGINAS','')
    return {'isbn13':expected,'title':title,'publisher':'Impedimenta','publisher_key':'impedimenta','publisher_website':HOME+'/',
        'source_url':response.url,'publisher_logo_url':HOME+'/wp-content/uploads/logo-movil.jpg',
        'authors':authors,'author_profiles_version':1,'translators':translators,'synopsis':'\n\n'.join(synopsis),
        'cover_url':cover,'publication_date':None,'page_count':int(pages) if pages.isdigit() else None,
        'product_form':'BB' if any(x in normalize(fields.get('ENCUADERNACION','')) for x in ['CARTONE','TAPA DURA']) else 'BC',
        'collections':[fields['COLECCION']] if fields.get('COLECCION') else [],
        'videos':[{'url':u,'caption':'Video · Impedimenta','content_type':'26'} for u in video_urls(response)]}

class ImpedimentaSpider(scrapy.Spider):
    name='impedimenta_v1';allowed_domains=list(HOSTS);custom_settings=AnagramaSpider.custom_settings
    def __init__(self,isbn,publisher='IMPEDIMENTA',title=None,profile_input=None,**kwargs):
        super().__init__(**kwargs);self.isbn=isbn13(isbn);self.title=title;self.profile_input=profile_input
        if normalize(publisher)!='IMPEDIMENTA':raise ValueError('Editorial no soportada')
    async def start(self):
        if self.profile_input:
            data=json.loads(Path(self.profile_input).read_text())
            if data['isbn13']!=self.isbn:raise ValueError('ISBN del perfil no coincide')
            yield scrapy.Request(safe_url(data['source_url']),callback=self.book,errback=self.failed)
        elif not self.title:raise ValueError('Impedimenta requiere título original para buscar y verificar el ISBN')
        else:yield scrapy.Request(HOME+'/?'+urlencode({'s':search_terms(self.title),'post_type':'product'}),callback=self.search,errback=self.failed)
    def failed(self,failure):self.crawler.stats.set_value('extraction_error',str(failure.value)[:400])
    def search(self,response):
        safe_url(response.url);self.candidates=[]
        if re.fullmatch(r'/producto/[^/]+/?',urlparse(response.url).path):yield from self.book(response);return
        for href in response.css('a[href]::attr(href)').getall():
            url=response.urljoin(href)
            try:safe_url(url)
            except ValueError:continue
            if re.fullmatch(r'/producto/[^/]+/?',urlparse(url).path) and url not in self.candidates:self.candidates.append(url)
        self.candidates=self.candidates[:12];yield from self.next_book()
    def next_book(self):
        if not self.candidates:self.crawler.stats.set_value('extraction_error','No se encontró una ficha editorial con el ISBN impreso solicitado');return
        yield scrapy.Request(self.candidates.pop(0),callback=self.book,errback=self.book_failed)
    def book_failed(self,failure):yield from self.next_book()
    def book(self,response):
        try:result=parse_book(response,self.isbn)
        except ValueError:
            if self.profile_input:raise
            yield from self.next_book();return
        yield result
