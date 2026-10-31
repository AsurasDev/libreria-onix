"""Official Periférica product pages, matched against the physical ISBN."""
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlencode, urlparse
import scrapy
from .anagrama import isbn13, normalize, safe_url as validate_url, paragraph_text, video_urls, AnagramaSpider

HOME='https://www.editorialperiferica.com'
HOSTS={'www.editorialperiferica.com','editorialperiferica.com'}

def safe_url(url):return validate_url(url,HOSTS)

def search_terms(title):
    words=re.findall(r'[A-Z0-9]+',normalize(title))
    return ' '.join(w for w in words if w not in {'EL','LA','LOS','LAS','UN','UNA','ED','EDICION'})

def parse_book(response,expected):
    safe_url(response.url)
    fields={}
    for node in response.css('.woocommerce-product-gallery .product-description-element'):
        text=paragraph_text(node)
        if ':' in text:
            key,value=text.split(':',1);fields[normalize(key)]=value.strip()
    if isbn13(fields.get('ISBN',''))!=isbn13(expected):
        raise ValueError('La ficha impresa no coincide con el ISBN solicitado')
    title=paragraph_text(response.css('h1.entry-title-details'))
    if not title:raise ValueError('Falta el título de la edición')
    authors=[]
    for link in response.css('.summary .product-block-author a[href]'):
        name=paragraph_text(link);url=safe_url(response.urljoin(link.attrib['href']))
        if not name or any(p['url']==url for p in authors):continue
        person={'name':name,'url':url,'source_url':response.url,'profile_status':'partial'}
        for profile in response.css('aside#secondary a.product-block-title[href]'):
            if response.urljoin(profile.attrib['href'])!=url or normalize(paragraph_text(profile))!=normalize(name):continue
            block=profile.xpath('../../..')
            biography='\n\n'.join(t for p in block.css('#descriptionCv p') if (t:=paragraph_text(p)))
            if biography:person.update(biography=biography,profile_status='completed')
            image=block.css('.autor-image img::attr(src)').get()
            if image:person['portrait_url']=safe_url(response.urljoin(image))
        authors.append(person)
    match=re.fullmatch(r'(\d{1,2})/(\d{4})',fields.get('PUBLICACION',''))
    published=date(int(match[2]),int(match[1]),1).isoformat() if match else None
    cover=response.css('.photo-book-details img::attr(src)').get() or response.css('.summary > div img::attr(src)').get()
    logo=response.css('header img::attr(src)').get()
    pages=fields.get('PAGINAS','')
    synopsis='\n\n'.join(t for p in response.css('#description p') if (t:=paragraph_text(p)))
    return {'isbn13':expected,'title':title,'publisher':'Periférica','publisher_key':'periferica','publisher_website':HOME+'/',
        'source_url':response.url,'publisher_logo_url':safe_url(response.urljoin(logo)) if logo else None,
        'authors':authors,'author_profiles_version':1,'translators':[{'name':fields['TRADUCCION DE']}] if fields.get('TRADUCCION DE') else [],
        'synopsis':synopsis,'cover_url':safe_url(response.urljoin(cover)) if cover else None,
        'product_form':'BB' if 'CARTONE' in normalize(title) else 'BC','page_count':int(pages) if pages.isdigit() else None,
        'publication_date':published,'publication_date_precision':'month',
        'collections':[fields['COLECCION']] if fields.get('COLECCION') else [],
        'videos':[{'url':u,'caption':'Video · Periférica','content_type':'26'} for u in video_urls(response)]}

class PerifericaSpider(scrapy.Spider):
    name='periferica_v1'
    allowed_domains=list(HOSTS)
    custom_settings=AnagramaSpider.custom_settings
    def __init__(self,isbn,publisher='PERIFERICA',title=None,profile_input=None,**kwargs):
        super().__init__(**kwargs);self.isbn=isbn13(isbn);self.title=title;self.profile_input=profile_input
        if normalize(publisher)!='PERIFERICA':raise ValueError('Editorial no soportada')
    async def start(self):
        if self.profile_input:
            data=json.loads(Path(self.profile_input).read_text())
            if data['isbn13']!=self.isbn:raise ValueError('ISBN del perfil no coincide')
            yield scrapy.Request(safe_url(data['source_url']),callback=self.book,errback=self.failed)
        elif not self.title:raise ValueError('Periférica requiere el título original de Celesa para localizar y verificar el ISBN')
        else:yield scrapy.Request(HOME+'/?'+urlencode({'s':search_terms(self.title),'post_type':'product'}),callback=self.search,errback=self.failed)
    def failed(self,failure):self.crawler.stats.set_value('extraction_error',str(failure.value)[:400])
    def search(self,response):
        safe_url(response.url)
        self.candidates=[]
        # WooCommerce redirects a unique search result directly to its ficha.
        if re.fullmatch(r'/libros/[^/]+/',urlparse(response.url).path):
            yield from self.book(response);return
        for href in response.css('a[href]::attr(href)').getall():
            url=response.urljoin(href)
            if not re.fullmatch(r'/libros/[^/]+/',urlparse(url).path):continue
            try:safe_url(url)
            except ValueError:continue
            if url not in self.candidates:self.candidates.append(url)
        self.candidates=self.candidates[:12]
        yield from self.next_book()
    def next_book(self):
        if not self.candidates:
            self.crawler.stats.set_value('extraction_error','No se encontró una ficha editorial con el ISBN impreso solicitado');return
        yield scrapy.Request(self.candidates.pop(0),callback=self.book,errback=self.book_failed)
    def book_failed(self,failure):yield from self.next_book()
    def book(self,response):
        try:result=parse_book(response,self.isbn)
        except ValueError:
            if self.profile_input:raise
            yield from self.next_book();return
        yield result
