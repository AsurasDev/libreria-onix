"""Polite, reusable index of the publisher's public catalogue (no site search)."""
import argparse,json,os,re,subprocess,sys,threading,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import scrapy
from scrapy.crawler import CrawlerProcess
from .anagrama import AnagramaSpider,normalize,safe_url as validate_url
from .asteroide import title_key
HOME='https://www.planetadelibros.com'
PAGEHOSTS={'www.planetadelibros.com','planetadelibros.com'}
HOSTS=PAGEHOSTS|{'proassetspdlcom.cdnstatics2.com','proassets.planetadelibros.com'}
CATALOGUE=HOME+'/libros?editoriales=9'
BOOTSTRAP=Path(__file__).parent/'data'/'seix_barral_catalogue.json'
CACHE=Path(os.environ.get('SEIX_BARRAL_INDEX','/tmp/seix-barral-catalogue.json'))
def safe_url(url):return validate_url(url,HOSTS)
def page_url(url):return validate_url(url,PAGEHOSTS)
def book_url(url):
    page_url(url)
    if not re.fullmatch(r'/libro-[^/]+/\d+',urlparse(url).path):raise ValueError('URL de libro no admitida')
    return url

def catalogue_entries(response):
    page_url(response.url);entries=[]
    for raw in response.css('script[type="application/ld+json"]::text').getall():
        try:data=json.loads(raw)
        except ValueError:continue
        if not isinstance(data,dict) or data.get('@type')!='ItemList':continue
        for row in data.get('itemListElement',[]):
            item=row.get('item') or {}
            if item.get('@type')!='Book' or not item.get('name'):continue
            try:url=book_url(item['url'])
            except (KeyError,ValueError):continue
            entries.append({'title':item['name'],'url':url})
    return entries

def load_index():
    for path in [CACHE,BOOTSTRAP]:
        try:
            data=json.loads(path.read_text())
            if isinstance(data,dict) and data.get('complete') and data.get('source_url')==CATALOGUE and isinstance(data.get('entries'),list) and data['entries']:return data
        except (OSError,ValueError,TypeError):pass
    return None

def candidates(entries,title):
    wanted=title_key(title);ranked=[]
    for item in entries:
        if not isinstance(item,dict):continue
        key=title_key(item.get('title',''))
        shared=len(wanted&key)
        # Celesa sometimes truncates a last word or mistypes a year. A strong
        # token overlap only locates candidates; the physical ISBN still decides.
        close=shared>=2 and shared/max(len(wanted),1)>=0.66 and shared/max(len(key),1)>=0.66
        if wanted and key and (wanted<=key or key<=wanted or close):
            try:url=book_url(item['url'])
            except (KeyError,ValueError):continue
            ranked.append((0 if key==wanted else len(key^wanted)+1,url))
    return list(dict.fromkeys(url for _,url in sorted(ranked)))[:12]

class SeixCatalogueSpider(scrapy.Spider):
    name='seix_barral_catalogue';allowed_domains=list(PAGEHOSTS);custom_settings=AnagramaSpider.custom_settings
    def __init__(self,**kwargs):super().__init__(**kwargs);self.entries={};self.pages=0;self.total=1;self.failed=False
    async def start(self):yield scrapy.Request(CATALOGUE,callback=self.catalogue,errback=self.error)
    def error(self,failure):self.failed=True
    def catalogue(self,response):
        page_url(response.url);rows=catalogue_entries(response)
        if not rows:self.failed=True;return
        for row in rows:self.entries[row['url']]=row
        self.pages+=1
        if self.pages%10==0:print(json.dumps({'catalogue_pages_read':self.pages}),flush=True)
        if self.pages==1:
            pages=[int(m[1]) for href in response.css('a[href]::attr(href)').getall() if (m:=re.fullmatch(r'/libros/p/(\d+)\?editoriales=9',href))]
            self.total=max([1,*pages])
            if self.total>100:self.failed=True;return
        if self.pages<self.total:yield scrapy.Request(HOME+'/libros/p/'+str(self.pages+1)+'?editoriales=9',callback=self.catalogue,errback=self.error)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',default=str(CACHE));args=parser.parse_args()
    process=CrawlerProcess({'LOG_ENABLED':False});crawler=process.create_crawler(SeixCatalogueSpider);process.crawl(crawler);process.start();spider=crawler.spider
    if spider.failed or spider.pages!=spider.total or not spider.entries:raise SystemExit('Índice editorial incompleto; se conserva la versión anterior')
    data={'source_url':CATALOGUE,'generated_at':datetime.now(timezone.utc).isoformat(),'complete':True,'pages':spider.pages,'entries':list(spider.entries.values())}
    path=Path(args.output);path.parent.mkdir(parents=True,exist_ok=True);tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False));tmp.replace(path)
    print(json.dumps({'catalogue_pages':spider.pages,'entries':len(spider.entries)}))

_next_refresh=0
def ensure_refresh():
    """Refresh at most daily, in a separate process; never block other publishers."""
    global _next_refresh
    if time.monotonic()<_next_refresh:return
    _next_refresh=time.monotonic()+3600
    data=load_index()
    try:
        if data and (datetime.now(timezone.utc)-datetime.fromisoformat(data['generated_at'])).total_seconds()<86400:return
    except (ValueError,KeyError,TypeError):pass
    def refresh():
        try:subprocess.run([sys.executable,'-m','enrichment.seix_catalogue','--output',str(CACHE)],check=True,timeout=1800)
        except (subprocess.SubprocessError,OSError):print(json.dumps({'catalogue_refresh':'failed','publisher':'Seix Barral','previous_index_preserved':True}),flush=True)
    threading.Thread(target=refresh,daemon=True).start()
if __name__=='__main__':main()
