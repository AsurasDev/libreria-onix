import argparse,json,sys
from pathlib import Path
from scrapy.crawler import CrawlerProcess
from scrapy import signals
from .anagrama import AnagramaSpider, normalize
from .asteroide import AsteroideSpider
from .periferica import PerifericaSpider
from .acantilado import AcantiladoSpider
from .impedimenta import ImpedimentaSpider
from .seix_barral import SeixBarralSpider
from .trotta import TrottaSpider
from .abada import AbadaSpider

def main():
    p=argparse.ArgumentParser();p.add_argument('--publisher',required=True);p.add_argument('--isbn',required=True);p.add_argument('--output',required=True);p.add_argument('--profile-input');p.add_argument('--title');args=p.parse_args()
    rows=[];process=CrawlerProcess({'LOG_ENABLED':False});spider={'LIBROS DEL ASTEROIDE':AsteroideSpider,'PERIFERICA':PerifericaSpider,'ACANTILADO -':AcantiladoSpider,'ACANTILADO':AcantiladoSpider,'IMPEDIMENTA':ImpedimentaSpider,'SEIX BARRAL':SeixBarralSpider,'TROTTA':TrottaSpider,'EDITORIAL TROTTA':TrottaSpider,'ABADA':AbadaSpider,'ABADA EDITORES':AbadaSpider}.get(normalize(args.publisher),AnagramaSpider); crawler=process.create_crawler(spider)
    def collected(item,response,spider):rows.append(dict(item))
    crawler.signals.connect(collected,signal=signals.item_scraped)
    process.crawl(crawler,isbn=args.isbn,publisher=args.publisher,profile_input=args.profile_input,**({'title':args.title} if spider in (AsteroideSpider,PerifericaSpider,AcantiladoSpider,ImpedimentaSpider,SeixBarralSpider,AbadaSpider) else {}));process.start()
    if len(rows)!=1:
        print(crawler.stats.get_value('extraction_error') or 'Extracción sin resultado; revisar HTTP o robots.txt',file=sys.stderr);return 2
    Path(args.output).write_text(json.dumps(rows[0],ensure_ascii=False));return 0
if __name__=='__main__':sys.exit(main())
