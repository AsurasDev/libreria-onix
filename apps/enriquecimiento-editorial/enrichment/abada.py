"""Abada Editores (PrestaShop): the public catalogue locates candidates by title and
the ficha técnica must print the requested ISBN. robots.txt forbids the site search."""
import argparse
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse
import scrapy
from parsel import Selector
from .anagrama import isbn13, normalize, safe_url as validate_url, paragraph_text, video_urls, AnagramaSpider
from .asteroide import title_key
from .directus import Directus

HOME='https://abadaeditores.com'
HOSTS={'abadaeditores.com','www.abadaeditores.com'}
# Root category: lists every product, 100 per page. Only ?page= is used (robots.txt
# forbids ?order=, ?n= and the search controller).
CATALOGUE=HOME+'/2-inicio'
MAX_PAGES=20
LOGO=HOME+'/img/logo-17353300701.jpg'


def abada_mapping(api):
    rows = api.rows('publisher_extractors', fields='publisher_text,script_key,enabled')
    matches = [row for row in rows if normalize(row['publisher_text']) == 'ABADA']
    if len(matches) > 1:
        raise ValueError('Hay asociaciones duplicadas para ABADA en Directus.')
    if not matches:
        return None
    mapping = matches[0]
    # Directus backed by SQLite can serialize boolean fields as 0 or 1.
    if mapping['script_key'] != 'abada_v1' or mapping['enabled'] not in (True, 1):
        raise ValueError('La asociación existente de ABADA en Directus es incompatible o está desactivada.')
    return mapping


def provision_abada_mapping(api):
    if abada_mapping(api) is None:
        # A deterministic ID and the unique publisher field protect concurrent deployments.
        api.ensure(
            'publisher_extractors',
            {'publisher_text': {'_eq': 'ABADA'}},
            {'publisher_text': 'ABADA', 'script_key': 'abada_v1', 'enabled': True},
            'ABADA',
        )
        if abada_mapping(api) is None:
            raise RuntimeError('Directus no confirmó la asociación activa para ABADA.')


def main():
    parser = argparse.ArgumentParser(description='Aprovisiona la asociación de Abada en Directus.')
    parser.add_argument('--provision', action='store_true', required=True)
    parser.parse_args()

    url = os.environ.get('DIRECTUS_URL')
    token = os.environ.get('ABADA_DEPLOY_DIRECTUS_TOKEN')
    if not url or not token:
        parser.error('Se requieren DIRECTUS_URL y ABADA_DEPLOY_DIRECTUS_TOKEN.')
    try:
        provision_abada_mapping(Directus(url=url, token=token))
    except (RuntimeError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 1
    print('Directus confirmó una asociación activa ABADA → abada_v1.')
    return 0


def safe_url(url):return validate_url(url,HOSTS)

def book_url(url):
    safe_url(url)
    if not re.fullmatch(r'/[a-z0-9-]+/\d+-[a-z0-9-]+\.html',urlparse(url).path):raise ValueError('La URL no es una ficha de libro de Abada')
    return url

def page_url(number):return CATALOGUE if number==1 else CATALOGUE+'?page='+str(number)

def catalogue_entries(response):
    safe_url(response.url);entries=[]
    for link in response.css('.js-product-miniature a.product_img_link[href][title]'):
        try:url=book_url(response.urljoin(link.attrib['href']))
        except ValueError:continue
        entries.append({'title':link.attrib['title'],'url':url})
    return entries

def page_count(response):
    pages=[int(m[1]) for href in response.css('a[href]::attr(href)').getall() if (m:=re.fullmatch(re.escape(CATALOGUE)+r'\?page=(\d+)',response.urljoin(href)))]
    return max([1,*pages])

def candidates(entries,title):
    wanted=title_key(title);ranked=[]
    for item in entries:
        key=title_key(item['title']);shared=len(wanted&key)
        # Celesa abbreviates and reorders titles («FILOSOFIA DE EL CAPITAL,LA»). The
        # title only proposes candidates; the printed ISBN decides.
        close=shared>=2 and shared/max(len(wanted),1)>=0.66 and shared/max(len(key),1)>=0.66
        if wanted and key and (wanted<=key or key<=wanted or close):ranked.append((0 if key==wanted else len(key^wanted)+1,item['url']))
    return list(dict.fromkeys(url for _,url in sorted(ranked)))[:12]

def product_data(response):
    raw=response.css('[data-product]::attr(data-product)').get()
    try:data=json.loads(raw) if raw else {}
    except ValueError:data={}
    return data if isinstance(data,dict) else {}

def html_paragraphs(value):
    if not isinstance(value,str) or not value.strip():return []
    node=Selector(text=value)
    return [t for p in node.css('p') if (t:=paragraph_text(p))] or ([t] if (t:=paragraph_text(node)) else [])

def parse_book(response,expected):
    book_url(response.url)
    features={}
    for row in response.css('.product-features dl.data-sheet'):
        key=normalize(paragraph_text(row.css('dt')))
        if key:features.setdefault(key,[]).append(' '.join(paragraph_text(row.css('dd')).split()))
    printed=features.get('ISBN',[])
    try:matches=len(printed)==1 and isbn13(printed[0])==isbn13(expected)
    except ValueError:matches=False
    if not matches:raise ValueError('La ficha impresa no coincide con el ISBN solicitado')
    data=product_data(response)
    if str(data.get('is_virtual','0'))!='0':raise ValueError('La ficha no corresponde a una edición en papel')
    title=' '.join(paragraph_text(response.css('h1.product_name')).split())
    if not title:raise ValueError('Falta el título editorial')
    authors=[]
    for link in response.css('.product-manufacturer a[href]'):
        name=' '.join(paragraph_text(link).split());url=response.urljoin(link.attrib['href'])
        if not name or not urlparse(url).path.startswith('/brand/'):continue
        url=safe_url(url)
        # Abada's author pages carry no biography or portrait.
        if not any(a['url']==url for a in authors):authors.append({'name':name,'url':url,'source_url':response.url,'profile_status':'partial'})
    # The long description holds the synopsis; on older fichas only the short one exists,
    # and on new ones the short text is a one-line blurb.
    synopsis=html_paragraphs(data.get('description')) or html_paragraphs(data.get('description_short'))
    pages=next((int(v) for v in features.get('PAGINAS',[]) if v.isdigit()),None)
    formats=' '.join(normalize(v) for v in features.get('FORMATO',[]))
    cover=((data.get('cover') or {}).get('bySize') or {}).get('superlarge_default',{}).get('url') if isinstance(data.get('cover'),dict) else None
    cover=cover or response.css('meta[property="og:image"]::attr(content)').get()
    return {'isbn13':expected,'title':title,'publisher':'Abada Editores','publisher_key':'abada','publisher_website':HOME+'/',
        'source_url':response.url,'publisher_logo_url':LOGO,
        'authors':authors,'author_profiles_version':1,'translators':[],'synopsis':'\n\n'.join(synopsis),
        'cover_url':safe_url(response.urljoin(cover)) if cover else None,'page_count':pages,
        'product_form':'BB' if any(x in formats for x in ['CARTONE','TAPA DURA','TELA']) else 'BC',
        'publication_date':None,'collections':[],
        'videos':[{'url':u,'caption':'Video · Abada','content_type':'26'} for u in video_urls(response)]}

class AbadaSpider(scrapy.Spider):
    name='abada_v1';allowed_domains=list(HOSTS);custom_settings=AnagramaSpider.custom_settings
    def __init__(self,isbn,publisher='ABADA',title=None,profile_input=None,**kwargs):
        super().__init__(**kwargs);self.isbn=isbn13(isbn);self.title=title;self.profile_input=profile_input
        self.entries={};self.pages=0;self.total=1;self.candidates=[]
        if normalize(publisher) not in {'ABADA','ABADA EDITORES'}:raise ValueError('Editorial no soportada')
    async def start(self):
        if self.profile_input:
            data=json.loads(Path(self.profile_input).read_text())
            if data['isbn13']!=self.isbn:raise ValueError('ISBN del perfil no coincide')
            yield scrapy.Request(book_url(data['source_url']),callback=self.book,errback=self.failed)
        elif not self.title:raise ValueError('Abada requiere el título original para localizar y verificar el ISBN')
        else:yield scrapy.Request(page_url(1),callback=self.catalogue,errback=self.failed)
    def failed(self,failure):self.crawler.stats.set_value('extraction_error',str(failure.value)[:400])
    def catalogue(self,response):
        rows=catalogue_entries(response)
        if not rows:self.crawler.stats.set_value('extraction_error','El catálogo de Abada no devolvió libros');return
        for row in rows:self.entries[row['url']]=row
        self.pages+=1
        if self.pages==1:
            self.total=page_count(response)
            if self.total>MAX_PAGES:self.crawler.stats.set_value('extraction_error','El catálogo de Abada tiene más páginas de las previstas');return
        if self.pages<self.total:yield scrapy.Request(page_url(self.pages+1),callback=self.catalogue,errback=self.failed);return
        self.candidates=candidates(list(self.entries.values()),self.title);yield from self.next_book()
    def next_book(self):
        if not self.candidates:self.crawler.stats.set_value('extraction_error','No se encontró una ficha de Abada con el ISBN impreso solicitado');return
        yield scrapy.Request(self.candidates.pop(0),callback=self.book,errback=self.book_failed)
    def book_failed(self,failure):yield from self.next_book()
    def book(self,response):
        try:result=parse_book(response,self.isbn)
        except ValueError:
            if self.profile_input:raise
            yield from self.next_book();return
        yield result


if __name__ == '__main__':
    sys.exit(main())
