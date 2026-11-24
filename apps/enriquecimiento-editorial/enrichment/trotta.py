"""Editorial Trotta: the official ficha is addressed by ISBN and must print that ISBN."""
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlparse
import scrapy
from .anagrama import isbn13, normalize, safe_url as validate_url, paragraph_text, video_urls, AnagramaSpider
from .asteroide import MONTHS

HOME='https://www.trotta.es'
HOSTS={'www.trotta.es','trotta.es'}
def safe_url(url):return validate_url(url,HOSTS)

def book_url(isbn):
    # The site resolves /libros/<slug>/<ISBN>/ by ISBN and ignores the slug.
    return HOME+'/libros/ficha/'+isbn13(isbn)+'/'

def detail_lines(response):
    return [t for p in response.css('.img_det .detalles > div > p') if (t:=' '.join(paragraph_text(p).split()))]

def publication_date(lines):
    # The ficha dates the current printing. Accept it only for an unreprinted first
    # edition; later editions and reprints would replace the original date.
    if not any(re.fullmatch(r'1. EDICION',normalize(l)) for l in lines):return None
    for line in lines:
        match=re.fullmatch(r'FECHA DE PUBLICACION:\s*([A-Z]+)\s+(\d{4})',normalize(line))
        if match and match[1].lower() in MONTHS:return date(int(match[2]),MONTHS.index(match[1].lower())+1,1).isoformat()
    return None

def parse_book(response,expected):
    safe_url(response.url)
    if not re.fullmatch(r'/libros/[^/]+/\d{13}/?',urlparse(response.url).path):raise ValueError('La URL no es una ficha de libro de Trotta')
    lines=detail_lines(response)
    printed=[l.split(':',1)[1] for l in lines if normalize(l).startswith('ISBN:')]
    try:matches=len(printed)==1 and isbn13(printed[0])==isbn13(expected)
    except ValueError:matches=False
    if not matches:raise ValueError('La ficha impresa no coincide con el ISBN solicitado')
    if 'PAPEL' not in {normalize(t) for t in response.css('.bookFormats .formatType::attr(title)').getall()}:
        raise ValueError('La ficha no ofrece la edición en papel')
    block=response.css('.datos_libro .titBlock')
    title=' '.join(paragraph_text(block.css('h4')).split())
    if not title:raise ValueError('Falta el título editorial')
    subtitle=' '.join(paragraph_text(block.css('h5')).split()).rstrip('.') or None
    authors=[]
    for link in block.css('a.det2[href]'):
        name=' '.join(paragraph_text(link).split());url=response.urljoin(link.attrib['href'])
        if not name or not urlparse(url).path.startswith('/autores/'):continue
        url=safe_url(url)
        if not any(a['url']==url for a in authors):authors.append({'name':name,'url':url})
    translators=[]
    for node in response.css('.datos_libro .det_text_intro p'):
        if normalize(paragraph_text(node)).startswith('TRADUCCION DE'):
            translators+=[{'name':n} for a in node.css('a') if (n:=' '.join(paragraph_text(a).split()))]
    collections=[]
    for link in block.css('p.coleccion a[href]'):
        name=' '.join(paragraph_text(link).split())
        if urlparse(response.urljoin(link.attrib['href'])).path.startswith('/colecciones/') and name and name not in collections:collections.append(name)
    pages=next((int(m[1]) for l in lines if (m:=re.fullmatch(r'(\d+) PAGINAS',normalize(l)))),None)
    binding=next((normalize(l) for l in lines if normalize(l).startswith('ENCUADERNADO EN')),'')
    cover=response.css('.img_det .lupa a.zoom::attr(href)').get() or response.css('.img_det > img::attr(src)').get()
    synopsis='\n\n'.join(t for p in response.css('.datos .descripcion p') if (t:=paragraph_text(p)))
    published=publication_date(lines)
    return {'isbn13':expected,'title':title,'subtitle':subtitle,'publisher':'Trotta','publisher_key':'trotta','publisher_website':HOME+'/',
        'source_url':response.url,'publisher_logo_url':HOME+'/static/img/logo_trotta2.png',
        'authors':authors,'translators':translators,'synopsis':synopsis,
        'cover_url':safe_url(response.urljoin(cover)) if cover else None,'page_count':pages,
        'product_form':'BB' if any(x in binding for x in ['CARTONE','TAPA DURA','TELA']) else 'BC',
        'publication_date':published,'publication_date_precision':'month','collections':collections,
        'videos':[{'url':u,'caption':'Video · Trotta','content_type':'26'} for u in video_urls(response)]}

def parse_author(response,expected_name):
    safe_url(response.url)
    if not urlparse(response.url).path.startswith('/autores/'):raise ValueError('La URL no es una ficha de autor de Trotta')
    # Only the profile header; the author's book list repeats the name in h3 tags.
    intro=response.css('#det .fila_intro')[:1]
    if normalize(paragraph_text(intro.css('.datos_libro h3')))!=normalize(expected_name):return {}
    profile={'source_url':response.url}
    biography='\n\n'.join(t for p in intro.css('.det_text_intro p') if (t:=paragraph_text(p)))
    if biography:profile['biography']=biography
    image=intro.css('.img_det img::attr(src)').get()
    if image:profile['portrait_url']=safe_url(response.urljoin(image))
    return profile

class TrottaSpider(scrapy.Spider):
    name='trotta_v1';allowed_domains=list(HOSTS);custom_settings=AnagramaSpider.custom_settings
    def __init__(self,isbn,publisher='TROTTA',title=None,profile_input=None,**kwargs):
        super().__init__(**kwargs);self.isbn=isbn13(isbn);self.profile_input=profile_input
        if normalize(publisher) not in {'TROTTA','EDITORIAL TROTTA'}:raise ValueError('Editorial no soportada')
    async def start(self):
        if self.profile_input:
            data=json.loads(Path(self.profile_input).read_text())
            if data['isbn13']!=self.isbn:raise ValueError('ISBN del perfil no coincide')
            url=safe_url(data['source_url'])
        else:url=book_url(self.isbn)
        yield scrapy.Request(url,callback=self.book,errback=self.failed)
    def failed(self,failure):
        response=getattr(failure.value,'response',None)
        message='Trotta no tiene una ficha publicada para este ISBN' if response is not None and response.status==404 else str(failure.value)
        self.crawler.stats.set_value('extraction_error',message[:400])
    def book(self,response):
        try:result=parse_book(response,self.isbn)
        except ValueError as exc:
            if self.profile_input:raise
            self.crawler.stats.set_value('extraction_error',str(exc)[:400]);return
        yield from self.next_author(result,0)
    def next_author(self,result,index):
        if index>=len(result['authors']):result['author_profiles_version']=1;yield result;return
        yield scrapy.Request(safe_url(result['authors'][index]['url']),callback=self.author,errback=self.author_failed,cb_kwargs={'result':result,'index':index},dont_filter=True)
    def author(self,response,result,index):
        person=result['authors'][index]
        try:person.update(parse_author(response,person['name']))
        except ValueError:person['profile_status']='error'
        else:person['profile_status']='completed' if person.get('biography') else 'partial'
        yield from self.next_author(result,index+1)
    def author_failed(self,failure):
        args=failure.request.cb_kwargs;args['result']['authors'][args['index']]['profile_status']='error'
        yield from self.next_author(args['result'],args['index']+1)
