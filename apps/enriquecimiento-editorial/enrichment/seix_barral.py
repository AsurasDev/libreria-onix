"""Seix Barral's official physical editions on PlanetadeLibros."""
import json,re
from datetime import date
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import scrapy
from parsel import Selector
from .anagrama import isbn13,normalize,paragraph_text,video_urls,AnagramaSpider
from .asteroide import MONTHS
from .seix_catalogue import HOME,HOSTS,PAGEHOSTS,safe_url,page_url,book_url,load_index,candidates
PUBLISHER_HOME=HOME+'/editorial/seix-barral/9'
LOGO='https://proassetspdlcom.cdnstatics2.com/usuaris/editorial/logo/d01f462b-2133-423c-856a-c6ae0b4dbb40-Seix-Barral.svg'

def flight_records(response):
    """Read public React Flight data as JSON and UTF-8 text, never execute scripts."""
    chunks=[]
    for raw in response.css('script::text').getall():
        raw=raw.strip().rstrip(';');prefix='self.__next_f.push('
        if not raw.startswith(prefix) or not raw.endswith(')'):continue
        try:row=json.loads(raw[len(prefix):-1])
        except ValueError:continue
        if isinstance(row,list) and len(row)==2 and row[0]==1 and isinstance(row[1],str):chunks.append(row[1])
    stream=''.join(chunks);encoded=stream.encode();texts={};records=[];decoder=json.JSONDecoder()
    for match in re.finditer(rb'([0-9a-f]+):T([0-9a-f]+),',encoded):
        end=match.end()+int(match[2],16)
        if end>len(encoded):continue
        try:texts[match[1].decode()]=encoded[match.end():end].decode('utf-8')
        except UnicodeDecodeError:continue
    for match in re.finditer(r'[0-9a-f]+:(?=[\[{])',stream):
        try:record,_=decoder.raw_decode(stream,match.end());records.append(record)
        except ValueError:continue
    return records,texts

def dictionaries(value):
    if isinstance(value,dict):
        yield value
        for child in value.values():yield from dictionaries(child)
    elif isinstance(value,list):
        for child in value:yield from dictionaries(child)

def complete_synopsis(response,title):
    paragraphs=[paragraph_text(p) for p in response.css('[class*="fichaLibro__sinopsis__text"] article p')]
    visible='\n\n'.join(p for p in paragraphs if p);options=[]
    records,texts=flight_records(response)
    for record in records:
        for obj in dictionaries(record):
            if normalize(obj.get('titulo',''))!=normalize(title) or not isinstance(obj.get('url'),str):continue
            if urlparse(obj['url']).path!=urlparse(response.url).path:continue
            value=obj.get('sinopsis')
            if isinstance(value,str) and re.fullmatch(r'\$[0-9a-f]+',value):value=texts.get(value[1:])
            if not isinstance(value,str) or value.startswith('$'):continue
            html=Selector(text=value)
            text='\n\n'.join(t for p in html.css('p') if (t:=paragraph_text(p))) or paragraph_text(html)
            if text:options.append(text)
    if options:return max([visible,*options],key=len)
    if visible.endswith('...'):raise ValueError('No se pudo recuperar la sinopsis completa de la ficha oficial')
    return visible

def publication_date(value):
    match=re.fullmatch(r'(\d{1,2})\s+(?:de\s+)?('+'|'.join(MONTHS)+r')\s+(?:de\s+)?(\d{4})',value.lower().strip())
    return date(int(match[3]),MONTHS.index(match[2])+1,int(match[1])).isoformat() if match else None

def parse_book(response,expected):
    page_url(response.url);fields={}
    for row in response.css('tr[class*="FichaTecnica"]'):
        key=normalize(paragraph_text(row.css('th')))
        if key:fields[key]=paragraph_text(row.css('td'))
    if isbn13(fields.get('ISBN',''))!=isbn13(expected):raise ValueError('La ficha no coincide con el ISBN solicitado')
    if normalize(fields.get('EDITORIAL',''))!='SEIX BARRAL':raise ValueError('La edición pertenece a otra editorial')
    form=normalize(fields.get('PRESENTACION',''))
    if not any(word in form for word in ['RUSTICA','CARTONE','TAPA DURA','TAPA BLANDA','BOLSILLO']) or any(word in form for word in ['EBOOK','EPUB','AUDIO','DIGITAL']):raise ValueError('La ficha no acredita una edición física')
    title=paragraph_text(response.css('h1[class*="FichaLibro"]'))
    if not title:raise ValueError('Falta el título editorial')
    authors=[]
    for link in response.css('[class*="fichaLibro__descripcion"] > ul a[href*="/autor/"]'):
        name=paragraph_text(link);url=page_url(response.urljoin(link.attrib['href']))
        if not name or any(a['url']==url for a in authors):continue
        person={'name':name,'url':url,'source_url':response.url,'profile_status':'partial'}
        for profile in response.css('h3[class*="autor__bio__nombre"] a[href]'):
            if response.urljoin(profile.attrib['href'])!=url or normalize(paragraph_text(profile))!=normalize(name):continue
            block=profile.xpath('../..')
            biography='\n\n'.join(t for p in block.css('[class*="autor__bio__descripcion"] p') if (t:=paragraph_text(p)))
            if biography:person.update(biography=biography,profile_status='completed')
            image=block.xpath('..').css('img[alt^="Retrato"]::attr(src)').get()
            if image:person['portrait_url']=safe_url(response.urljoin(image))
        authors.append(person)
    cover=None
    for image in response.css('img[alt][src]'):
        if normalize(image.attrib['alt'])=='PORTADA '+normalize(title):cover=safe_url(response.urljoin(image.attrib['src']));break
    pages=fields.get('PAGINAS','');published=publication_date(fields.get('PUBLICACION',''))
    return {'isbn13':expected,'title':title,'publisher':'Seix Barral','publisher_key':'seix_barral','publisher_website':PUBLISHER_HOME,
        'source_url':response.url,'publisher_logo_url':LOGO,'authors':authors,'author_profiles_version':1,
        'translators':[{'name':value} for key in ['TRADUCCION','TRADUCTOR','TRADUCTORA','TRADUCTORES'] if (value:=fields.get(key))],
        'synopsis':complete_synopsis(response,title),'cover_url':cover,'page_count':int(pages) if pages.isdigit() else None,
        'publication_date':published,'publication_date_precision':'day','publication_date_source_url':response.url if published else None,
        'product_form':'BB' if any(w in form for w in ['CARTONE','TAPA DURA']) else 'BC',
        'collections':[fields['COLECCION']] if fields.get('COLECCION') else [],
        'videos':[{'url':u,'caption':'Video · Seix Barral','content_type':'26'} for u in video_urls(response)]}

class SeixBarralSpider(scrapy.Spider):
    name='seix_barral_v1';allowed_domains=list(PAGEHOSTS);custom_settings=AnagramaSpider.custom_settings
    def __init__(self,isbn,publisher='SEIX BARRAL',title=None,profile_input=None,**kwargs):
        super().__init__(**kwargs);self.isbn=isbn13(isbn);self.title=title;self.profile_input=profile_input;self.candidates=[];self.seen=set()
        if normalize(publisher)!='SEIX BARRAL':raise ValueError('Editorial no soportada')
    async def start(self):
        if self.profile_input:
            data=json.loads(Path(self.profile_input).read_text())
            if data['isbn13']!=self.isbn:raise ValueError('ISBN del perfil no coincide')
            yield scrapy.Request(book_url(data['source_url']),callback=self.book,errback=self.failed)
        elif not self.title:raise ValueError('Seix Barral requiere el título original para localizar y verificar el ISBN')
        else:
            index=load_index();self.candidates=candidates(index['entries'],self.title) if index else []
            if self.candidates:
                for request in self.next_book():yield request
            else:yield scrapy.Request(PUBLISHER_HOME,callback=self.editorial,errback=self.failed)
    def failed(self,failure):self.crawler.stats.set_value('extraction_error',str(failure.value)[:400])
    def editorial(self,response):
        page_url(response.url);entries=[]
        for link in response.css('a[href][title]'):
            try:url=book_url(response.urljoin(link.attrib['href']))
            except ValueError:continue
            entries.append({'title':link.attrib['title'],'url':url})
        self.candidates=candidates(entries,self.title);yield from self.next_book()
    def next_book(self):
        while self.candidates:
            url=book_url(self.candidates.pop(0))
            if url in self.seen:continue
            self.seen.add(url);yield scrapy.Request(url,callback=self.book,errback=self.book_failed);return
        self.crawler.stats.set_value('extraction_error','No se encontró una ficha física de Seix Barral con el ISBN solicitado; revisar el índice editorial')
    def book_failed(self,failure):yield from self.next_book()
    def book(self,response):
        try:result=parse_book(response,self.isbn)
        except ValueError:
            if self.profile_input:raise
            # Only edition links of this same work, bounded; verify every ISBN.
            variants=[]
            for link in response.css('a[href*="?soporte="]'):
                url=response.urljoin(link.attrib['href'])
                try:book_url(url)
                except ValueError:continue
                if urlparse(url).path==urlparse(response.url).path and url not in self.seen and url not in variants:variants.append(url)
            if len(self.seen)<20:self.candidates=variants[:4]+self.candidates
            yield from self.next_book();return
        yield result
