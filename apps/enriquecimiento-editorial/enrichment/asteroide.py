"""Official Libros del Asteroide catalogue; physical editions matched by ISBN."""
import re
from datetime import date
import scrapy
from .anagrama import isbn13, normalize, safe_url as validate_url, paragraph_text, video_urls, AnagramaSpider
HOSTS={'www.librosdelasteroide.com','librosdelasteroide.com'}
HOME='https://www.librosdelasteroide.com'
MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']
def safe_url(url):return validate_url(url,HOSTS)
def title_key(value):
    value=re.sub(r'\b([A-Z])\.\s*(?=[A-Z]\.)',r'\1',normalize(value))
    return set(re.findall(r'[A-Z0-9]+',value))-{'EL','LA','LOS','LAS','UN','UNA','DE','DEL','Y','A'}
def parse_book(response,expected):
    safe_url(response.url)
    fields={normalize(li.css('span').xpath('string(.)').get('').rstrip(':')):paragraph_text(li.css('div')) for li in response.css('#paper li')}
    if isbn13(fields.get('ISBN',''))!=isbn13(expected):raise ValueError('La edición en papel no coincide con el ISBN solicitado')
    title=paragraph_text(response.css('h1'))
    if not title:raise ValueError('Falta el título editorial')
    authors=[]
    for link in response.css('div.border a[href*="/autor/"]'):
        name=paragraph_text(link.css('h6'))
        if name and not any(a['name']==name for a in authors):authors.append({'name':name,'url':safe_url(response.urljoin(link.attrib['href']))})
    publication=fields.get('PUBLICACION','')
    match=re.search(r'('+'|'.join(MONTHS)+r'),?\s+(\d{4})',publication.lower())
    published=date(int(match[2]),MONTHS.index(match[1])+1,1).isoformat() if match else None
    cover=response.css('section div.col-md-4 img::attr(src)').get()
    synopsis='\n\n'.join(t for p in response.css('#sipnosis p') if (t:=paragraph_text(p)))
    pages=fields.get('NUMERO PAGINAS','')
    translators=[]
    for li in response.css('h1 + ul li'):
        text=paragraph_text(li)
        if text.startswith('Traducción:'):
            translators.append({'name':text.split(':',1)[1].strip()})
    return {'isbn13':expected,'title':title,'publisher':'Libros del Asteroide','publisher_key':'asteroide','publisher_website':HOME+'/',
        'publisher_logo_url':HOME+'/assets/images/logo.svg','source_url':response.url,'authors':authors,'translators':translators, 'synopsis':synopsis,
        'cover_url':safe_url(response.urljoin(cover)) if cover else None,'product_form':'BC',
        'publication_date':published,'publication_date_precision':'month','page_count':int(pages) if pages.isdigit() else None,
        'collections':['Libros del Asteroide'],'videos':[{'url':u,'content_type':'26','caption':'Video · Libros del Asteroide'} for u in video_urls(response)]}
class AsteroideSpider(scrapy.Spider):
    name='asteroide_v1'
    allowed_domains=list(HOSTS)
    custom_settings=AnagramaSpider.custom_settings
    def __init__(self,isbn,publisher='LIBROS DEL ASTEROIDE',title=None,profile_input=None,**kwargs):
        super().__init__(**kwargs);self.isbn=isbn13(isbn);self.title=title;self.profile_input=profile_input
        if normalize(publisher)!='LIBROS DEL ASTEROIDE':raise ValueError('Editorial no soportada')
    async def start(self):
        if self.profile_input:
            import json
            from pathlib import Path
            result=json.loads(Path(self.profile_input).read_text())
            if result['isbn13']!=self.isbn:raise ValueError('ISBN del perfil no coincide')
            for item in self.next_author(result,0):yield item
        elif not self.title:raise ValueError('Asteroide requiere el título original de Celesa para localizar la ficha y verificar su ISBN')
        else:yield scrapy.Request(HOME+'/libros',callback=self.catalogue,errback=self.failed)
    def failed(self,failure):self.crawler.stats.set_value('extraction_error',str(failure.value)[:400])
    def catalogue(self,response):
        safe_url(response.url);wanted=title_key(self.title);candidates=[]
        for link in response.css('a[href*="/libro/"]'):
            key=title_key(paragraph_text(link.css('h4')))
            if key and wanted and (key<=wanted or wanted<=key):candidates.append(response.urljoin(link.attrib['href']))
        self.candidates=list(dict.fromkeys(candidates))[:8]
        yield from self.next_book()
    def next_book(self):
        if not self.candidates:self.crawler.stats.set_value('extraction_error','No se encontró una edición impresa con el ISBN solicitado');return
        yield scrapy.Request(safe_url(self.candidates.pop(0)),callback=self.book,errback=self.book_failed)
    def book_failed(self,failure):yield from self.next_book()
    def book(self,response):
        try:result=parse_book(response,self.isbn)
        except ValueError:yield from self.next_book();return
        yield from self.next_author(result,0)
    def next_author(self,result,index):
        if index>=len(result['authors']):result['author_profiles_version']=1;yield result;return
        person=result['authors'][index]
        yield scrapy.Request(safe_url(person['url']),callback=self.author,errback=self.author_failed,cb_kwargs={'result':result,'index':index})
    def author(self,response,result,index):
        safe_url(response.url);person=result['authors'][index]
        headings=response.css('h1')
        if normalize(paragraph_text(headings))!=normalize(person['name']):
            person['profile_status']='partial'
        else:
            container=headings.xpath('..')
            person['biography']='\n\n'.join(t for p in container.css('p') if (t:=paragraph_text(p)))
            person['source_url']=response.url
            portrait=response.css('section img[src*="/authors/"]::attr(src)').get()
            if portrait:person['portrait_url']=safe_url(response.urljoin(portrait))
            person['profile_status']='completed' if person.get('biography') else 'partial'
        yield from self.next_author(result,index+1)
    def author_failed(self,failure):
        args=failure.request.cb_kwargs;args['result']['authors'][args['index']]['profile_status']='error'
        yield from self.next_author(args['result'],args['index']+1)
