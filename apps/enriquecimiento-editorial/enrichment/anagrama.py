import json,re,unicodedata
from urllib.parse import urlparse,urlencode,parse_qs,urlunparse
import scrapy

HOSTS={'www.anagrama-ed.es','anagrama-ed.es','search.anagrama-ed.es','cms.anagrama-ed.es'}

def isbn13(value):
    s=re.sub(r'[\s-]','',str(value))
    if not re.fullmatch(r'97[89]\d{10}',s) or sum(int(n)*(1 if i%2==0 else 3) for i,n in enumerate(s))%10:
        raise ValueError('ISBN-13 no válido')
    return s

def normalize(value):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFKD',value) if not unicodedata.combining(c)).upper().split())

def safe_url(url,hosts=HOSTS):
    p=urlparse(url)
    if p.scheme!='https' or p.hostname not in hosts or p.username or p.password or p.port not in (None,443):raise ValueError('URL editorial no permitida')
    return url

def canonical_video_url(value):
    """Store a provider URL, never arbitrary iframe HTML or autoplay parameters."""
    try:
        p=urlparse(value)
        if p.scheme!='https' or p.username or p.password or p.port not in (None,443):return None
        host=(p.hostname or '').lower();parts=p.path.strip('/').split('/')
        if host in {'youtube.com','www.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com','youtu.be'}:
            id=(parts[0] if host=='youtu.be' else parse_qs(p.query).get('v',[''])[0] if p.path=='/watch' else parts[1] if len(parts)==2 and parts[0] in {'embed','shorts'} else '')
            if re.fullmatch(r'[A-Za-z0-9_-]{11}',id):return 'https://www.youtube.com/watch?v='+id
        elif host in {'vimeo.com','www.vimeo.com','player.vimeo.com'}:
            id=parts[-1]
            if re.fullmatch(r'\d+',id) and (len(parts)==1 or len(parts)==2 and parts[0]=='video'):return 'https://vimeo.com/'+id
        elif host in HOSTS and p.path.lower().endswith(('.mp4','.webm')):
            return urlunparse(p._replace(fragment=''))
    except (ValueError,TypeError):pass
    return None

def video_urls(response):
    values=response.css('meta[property="og:video"]::attr(content), meta[property="og:video:url"]::attr(content), iframe::attr(src), iframe::attr(data-src), video::attr(src), video source::attr(src)').getall()
    for raw in response.css('script[type="application/ld+json"]::text').getall():
        try:
            obj=json.loads(raw);nodes=obj.get('@graph',[obj]) if isinstance(obj,dict) else obj
            values.extend(x.get('embedUrl') or x.get('contentUrl') for x in nodes if isinstance(x,dict) and x.get('@type')=='VideoObject')
        except (ValueError,TypeError):continue
    return list(dict.fromkeys(url for value in values if value for url in [canonical_video_url(response.urljoin(value))] if url))

def linked_video_pages(response):
    urls=[]
    for href in response.css('main a[href]::attr(href)').getall():
        url=response.urljoin(href);p=urlparse(url)
        if p.path.startswith('/video/'):
            try:safe_url(url)
            except ValueError:continue
            canonical=urlunparse(p._replace(query='',fragment=''))
            if canonical not in urls:urls.append(canonical)
    return urls[:10]

def parse_video(response):
    safe_url(response.url)
    if not urlparse(response.url).path.startswith('/video/'):raise ValueError('No es una ficha de video editorial')
    title=' '.join(response.css('h1').xpath('string(.)').get('').split()) or 'Video · Editorial Anagrama'
    kind='26' if 'TRAILER' in normalize(title) else '13' if re.search(r'\bLEE\b',normalize(title)) else '11'
    return [{'url':url,'caption':title,'content_type':kind} for url in video_urls(response)]

def paragraph_text(selector):
    # Keep explicit editorial line breaks while joining inline emphasis as text.
    parts=['\0' if getattr(node.root,'tag',None)=='br' else (node.get() or '') for node in selector.xpath('.//text() | .//br')]
    return '\n'.join(' '.join(line.split()) for line in ''.join(parts).split('\0') if line.strip())

def parse_book(response,expected):
    graph=[]
    for raw in response.css('script[type="application/ld+json"]::text').getall():
        obj=json.loads(raw)
        graph.extend(obj.get('@graph',[obj]) if isinstance(obj,dict) else obj)
    candidates=[b for b in graph if b.get('@type')=='Book' and re.sub(r'[\s-]','',str(b.get('isbn','')))==expected]
    if len(candidates)!=1:raise ValueError('La ficha no contiene exactamente el ISBN solicitado')
    book=candidates[0]
    title=book.get('name','').strip()
    if not title:raise ValueError('La ficha no contiene título')
    authors=book.get('author',[]);authors=authors if isinstance(authors,list) else [authors]
    authors=[{'name':a['name'].strip(),'url':a.get('url')} for a in authors if isinstance(a,dict) and a.get('name')]
    image=book.get('image',{})
    cover=next((x.get('contentUrl') for x in graph if isinstance(image,dict) and x.get('@id')==image.get('@id')),None) or book.get('thumbnailUrl')
    if cover:safe_url(cover)
    synopsis_block=response.xpath('//h2[normalize-space()="Sinopsis"]/following-sibling::div[1]')
    # Inline emphasis must stay inside its paragraph. Joining every text node
    # with a newline used to split names/titles into standalone ONIX paragraphs.
    paragraphs=synopsis_block.xpath('.//p')
    synopsis='\n\n'.join(paragraph_text(p) for p in paragraphs)
    if not paragraphs:
        synopsis=paragraph_text(synopsis_block)
    translators=[]
    for el in response.xpath('//*[contains(text(),"Traducción de")]'):
        value=' '.join(el.xpath('.//text()').getall()).strip()
        if value.startswith('Traducción de ') and len(value)<300:translators.append({'name':value.removeprefix('Traducción de ').strip()})
    slug=urlparse(response.url).path.split('/')[2]
    collection=[]
    for link in response.css('a[href]'):
        if urlparse(link.attrib['href']).path.rstrip('/').rsplit('/',1)[-1]==slug:
            label=' '.join(link.xpath('.//text()').getall()).strip()
            if label and label not in collection:collection.append(label)
    code=response.xpath('//*[normalize-space(text())="CÓDIGO"]/following-sibling::*[1]/text()').get()
    offers=book.get('offers',[]);offers=offers if isinstance(offers,list) else [offers]
    price=next(({'amount':str(x['price']),'currency':x.get('priceCurrency'),'tax_included':True} for x in offers if x.get('price') is not None),None)
    forms={'Paperback':'BC','Hardcover':'BB','EBook':'DG','AudiobookFormat':'AJ'}
    form=forms.get(str(book.get('bookFormat','')).rsplit('/',1)[-1])
    logo=next((x.get('logo') for x in graph if x.get('@type')=='Organization' and x.get('name')=='Editorial Anagrama' and isinstance(x.get('logo'),str)),None)
    if logo:safe_url(logo)
    return {'publisher_logo_url':logo,'isbn13':expected,'publisher':'Editorial Anagrama','title':title,'authors':authors,'translators':list({x['name']:x for x in translators}.values()),'product_form':form,'page_count':book.get('numberOfPages'),'publication_date':book.get('datePublished'),'synopsis':synopsis or book.get('description'),'cover_url':cover,'collections':collection,'source_url':safe_url(response.url),'source_price':price,'script_key':'anagrama_v1','publisher_code':code}

def parse_author(response,expected_name):
    safe_url(response.url)
    if not urlparse(response.url).path.startswith('/autor/'):raise ValueError('La URL no es una ficha de autor')
    heading=response.css('h1')
    name=' '.join(heading.xpath('string(.)').get('').split())
    if normalize(name)!=normalize(expected_name):raise ValueError('La ficha no corresponde al autor solicitado')
    texts=[' '.join(p.xpath('string(.)').get('').split()) for p in heading.xpath('parent::*').css('.prose p')]
    credits=[p for p in texts if re.match(r'^(fotograf[ií]a|foto|©)',p,re.I)]
    bio='\n\n'.join(p for p in texts if p and p not in credits)
    images=[i for i in response.css('img[src]') if '/autores/' in i.attrib['src'] and normalize(i.attrib.get('alt',''))==normalize(name)]
    portrait=safe_url(response.urljoin(images[0].attrib['src'])) if images else None
    return {'biography':bio or None,'portrait_url':portrait,'portrait_credit':' '.join(credits) or None,
            'source_url':response.url,'profile_status':'completed' if bio and portrait else 'partial'}

class AnagramaSpider(scrapy.Spider):
    name='anagrama_v1'
    allowed_domains=list(HOSTS)
    custom_settings={'ROBOTSTXT_OBEY':True,'CONCURRENT_REQUESTS':1,'DOWNLOAD_DELAY':2,'RANDOMIZE_DOWNLOAD_DELAY':True,'AUTOTHROTTLE_ENABLED':True,'AUTOTHROTTLE_START_DELAY':2,'AUTOTHROTTLE_MAX_DELAY':15,'DOWNLOAD_TIMEOUT':40,'RETRY_TIMES':2,'USER_AGENT':'LibreriaCatalogBot/1.0 (bibliographic metadata)','LOG_LEVEL':'ERROR','DOWNLOAD_MAXSIZE':5000000,'COOKIES_ENABLED':False}
    def __init__(self,isbn,publisher='ANAGRAMA',profile_input=None,**kwargs):
        super().__init__(**kwargs);self.isbn=isbn13(isbn);self.profile_input=profile_input
        if normalize(publisher) not in {'ANAGRAMA','EDITORIAL ANAGRAMA'}:raise ValueError('Editorial no soportada por este extractor')
    async def start(self):
        if self.profile_input:
            from pathlib import Path
            result=json.loads(Path(self.profile_input).read_text())
            if result['isbn13']!=self.isbn:raise ValueError('ISBN del perfil no coincide')
            for request in self.next_author(result,0):yield request
            return
        yield scrapy.Request('https://search.anagrama-ed.es/search?'+urlencode({'q':self.isbn}),callback=self.search,errback=self.failed)
    def failed(self,failure):
        self.crawler.stats.set_value('extraction_error',str(failure.value)[:400])
    def search(self,response):
        payload=response.json()
        matches=[r for r in payload.get('results',[]) if r.get('tipo')=='libro' and '/'+self.isbn+'/' in r.get('slug','')]
        urls=list(dict.fromkeys('https://www.anagrama-ed.es'+r['slug'] for r in matches))
        if len(urls)!=1:self.crawler.stats.set_value('extraction_error','No se encontró una ficha única para el ISBN');return
        yield scrapy.Request(safe_url(urls[0]),callback=self.book,errback=self.failed,cb_kwargs={'search_metadata':matches[0]})
    def book(self,response,search_metadata):
        try:
            result=parse_book(response,self.isbn)
            result['subtitle']=search_metadata.get('subtitulo') or None
            result['videos']=[{'url':url,'caption':'Video · '+result['title'],'content_type':'26'} for url in video_urls(response)]
            yield from self.next_video(result,linked_video_pages(response),0)
        except Exception as e:self.crawler.stats.set_value('extraction_error',str(e))

    def next_video(self,result,pages,index):
        if index>=len(pages):
            result['videos']=list({video['url']:video for video in result.get('videos',[])}.values())
            result['video_extraction_version']=1
            yield from self.next_author(result,0)
            return
        yield scrapy.Request(pages[index],callback=self.video,errback=self.video_failed,dont_filter=True,cb_kwargs={'result':result,'pages':pages,'index':index})

    def video(self,response,result,pages,index):
        try:result['videos'].extend(parse_video(response))
        except Exception as error:result.setdefault('video_warnings',[]).append(str(error)[:300])
        yield from self.next_video(result,pages,index+1)

    def video_failed(self,failure):
        values=failure.request.cb_kwargs;result=values['result']
        result.setdefault('video_warnings',[]).append('No se pudo leer un video enlazado por la editorial')
        yield from self.next_video(result,values['pages'],values['index']+1)

    def next_author(self,result,index):
        if index>=len(result['authors']):
            result['author_profiles_version']=1
            yield result
            return
        person=result['authors'][index]
        try:
            url=safe_url(person.get('url') or '')
            if not urlparse(url).path.startswith('/autor/'):raise ValueError('URL de autor ausente o inválida')
        except ValueError as error:
            person.update(profile_status='partial',profile_error=str(error))
            yield from self.next_author(result,index+1)
            return
        yield scrapy.Request(url,callback=self.author,errback=self.author_failed,dont_filter=True,
            cb_kwargs={'result':result,'index':index})

    def author(self,response,result,index):
        try:result['authors'][index].update(parse_author(response,result['authors'][index]['name']))
        except Exception as error:result['authors'][index].update(profile_status='error',profile_error=str(error)[:400])
        yield from self.next_author(result,index+1)

    def author_failed(self,failure):
        values=failure.request.cb_kwargs;result=values['result'];index=values['index']
        result['authors'][index].update(profile_status='error',profile_error=str(failure.value)[:400])
        yield from self.next_author(result,index+1)
