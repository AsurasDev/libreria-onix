"""Acantilado: exact physical ISBN and first-edition date from its official excerpt."""
import io
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlencode, urlparse
import scrapy
from pypdf import PdfReader
from .anagrama import isbn13, normalize, safe_url as validate_url, paragraph_text, video_urls, AnagramaSpider
from .asteroide import MONTHS

HOME='https://www.acantilado.es'
HOSTS={'www.acantilado.es','acantilado.es'}
def safe_url(url):return validate_url(url,HOSTS)

def excerpt_date(text,expected):
    """Require the same printed ISBN; never substitute reprint, copyright or website dates."""
    text=normalize(text)
    found=False
    for value in re.findall(r'I\s*S\s*B\s*N\s*:?\s*([0-9][0-9\s-]{11,30}[0-9])',text):
        try:found=found or isbn13(value)==isbn13(expected)
        except ValueError:pass
    if not found:return None
    match=re.search(r'PRIMERA\s+EDICION\s+('+ '|'.join(m.upper() for m in MONTHS)+r')\s+DE\s+(\d(?:\s*\d){3})(?!\d)',text)
    if not match:return None
    return date(int(re.sub(r'\s','',match[2])),MONTHS.index(match[1].lower())+1,1).isoformat()

def parse_book(response,expected):
    safe_url(response.url);fields={};nodes={}
    for node in response.css('.cont_datos p'):
        label=paragraph_text(node.css('.leyenda')).rstrip(':')
        if not label:continue
        key=normalize(label)
        key={'AUTORES':'AUTOR','TRADUCTORES':'TRADUCTOR'}.get(key,key)
        text=paragraph_text(node)
        fields[key]=text.split(':',1)[-1].strip();nodes[key]=node
    if isbn13(fields.get('ISBN',''))!=isbn13(expected):raise ValueError('La ficha impresa no coincide con el ISBN solicitado')
    title=paragraph_text(response.css('h1.producto_titulo'))
    if not title:raise ValueError('Falta el título editorial')
    authors=[]
    for link in nodes.get('AUTOR',response.css('missing')).css('a[href]'):
        authors.append({'name':paragraph_text(link),'url':safe_url(response.urljoin(link.attrib['href']))})
    translators=[{'name':paragraph_text(a)} for a in nodes.get('TRADUCTOR',response.css('missing')).css('a')]
    cover=response.css('.woocommerce-product-gallery__image a::attr(href)').get()
    collections=[paragraph_text(a) for a in nodes.get('COLECCION',response.css('missing')).css('a')]
    excerpt=None
    for link in response.css('.btportada a[href]'):
        if 'EXTRACTO' in normalize(paragraph_text(link)):
            candidate=safe_url(response.urljoin(link.attrib['href']))
            if urlparse(candidate).path.lower().endswith('.pdf'):excerpt=candidate
    pages=fields.get('PAGINAS','')
    return {'isbn13':expected,'title':title,'publisher':'Acantilado','publisher_key':'acantilado','publisher_website':HOME+'/',
        'source_url':response.url,'publisher_logo_url':HOME+'/wp-content/uploads/acantilado-editorial-logo.png',
        'authors':authors,'translators':translators,'synopsis':'\n\n'.join(t for p in response.css('.sinopsis p') if (t:=paragraph_text(p))),
        'cover_url':safe_url(response.urljoin(cover)) if cover else None,'page_count':int(pages) if pages.isdigit() else None,
        'product_form':'BB' if any(x in normalize(fields.get('ENCUADERNACION','')) for x in ['CARTONE','TAPA DURA']) else 'BC',
        'publication_date':None,'publication_date_precision':'month','collections':collections,'excerpt_url':excerpt,
        'videos':[{'url':u,'caption':'Video · Acantilado','content_type':'26'} for u in video_urls(response)]}

class AcantiladoSpider(scrapy.Spider):
    name='acantilado_v1';allowed_domains=list(HOSTS);custom_settings=AnagramaSpider.custom_settings
    def __init__(self,isbn,publisher='ACANTILADO -',title=None,profile_input=None,**kwargs):
        super().__init__(**kwargs);self.isbn=isbn13(isbn);self.profile_input=profile_input
        if normalize(publisher) not in {'ACANTILADO','ACANTILADO -'}:raise ValueError('Editorial no soportada')
    async def start(self):
        if self.profile_input:
            data=json.loads(Path(self.profile_input).read_text())
            if data['isbn13']!=self.isbn:raise ValueError('ISBN del perfil no coincide')
            yield scrapy.Request(safe_url(data['source_url']),callback=self.book,errback=self.failed)
        else:yield scrapy.Request(HOME+'/?'+urlencode({'s':self.isbn}),callback=self.search,errback=self.failed)
    def failed(self,failure):self.crawler.stats.set_value('extraction_error',str(failure.value)[:400])
    def search(self,response):
        safe_url(response.url);self.candidates=[]
        if re.fullmatch(r'/catalogo/[^/]+/',urlparse(response.url).path):yield from self.book(response);return
        for href in response.css('h2.entry-title a::attr(href)').getall():
            url=response.urljoin(href)
            try:safe_url(url)
            except ValueError:continue
            if re.fullmatch(r'/catalogo/[^/]+/',urlparse(url).path) and url not in self.candidates:self.candidates.append(url)
        self.candidates=self.candidates[:8];yield from self.next_book()
    def next_book(self):
        if not self.candidates:self.crawler.stats.set_value('extraction_error','No se encontró una ficha editorial con el ISBN impreso solicitado');return
        yield scrapy.Request(self.candidates.pop(0),callback=self.book,errback=self.book_failed)
    def book_failed(self,failure):yield from self.next_book()
    def book(self,response):
        try:result=parse_book(response,self.isbn)
        except ValueError:
            if self.profile_input:raise
            yield from self.next_book();return
        if result.get('excerpt_url'):
            yield scrapy.Request(result['excerpt_url'],callback=self.excerpt,errback=self.excerpt_failed,cb_kwargs={'result':result})
        else:yield from self.next_author(result,0)
    def excerpt(self,response,result):
        safe_url(response.url)
        try:
            pdf=PdfReader(io.BytesIO(response.body));text='\n'.join(page.extract_text() or '' for page in pdf.pages[:4])
            result['publication_date']=excerpt_date(text,self.isbn)
            if result['publication_date']:result['publication_date_source_url']=response.url
        except Exception as exc:result['excerpt_error']=type(exc).__name__
        yield from self.next_author(result,0)
    def excerpt_failed(self,failure):
        result=failure.request.cb_kwargs['result'];result['excerpt_error']='No se pudo recuperar el extracto oficial'
        yield from self.next_author(result,0)
    def next_author(self,result,index):
        if index>=len(result['authors']):result['author_profiles_version']=1;yield result;return
        yield scrapy.Request(safe_url(result['authors'][index]['url']),callback=self.author,errback=self.author_failed,cb_kwargs={'result':result,'index':index},dont_filter=True)
    def author(self,response,result,index):
        safe_url(response.url);person=result['authors'][index]
        if normalize(paragraph_text(response.css('h1.page-title')))==normalize(person['name']):
            person['biography']='\n\n'.join(t for p in response.css('main > .summary > p') if (t:=paragraph_text(p)))
            image=response.css('main > .images img::attr(data-src)').get() or response.css('main > .images img::attr(src)').get()
            if image:person['portrait_url']=safe_url(response.urljoin(image))
            person['source_url']=response.url
        person['profile_status']='completed' if person.get('biography') else 'partial'
        yield from self.next_author(result,index+1)
    def author_failed(self,failure):
        args=failure.request.cb_kwargs;args['result']['authors'][args['index']]['profile_status']='error'
        yield from self.next_author(args['result'],args['index']+1)
