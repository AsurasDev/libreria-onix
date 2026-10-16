import argparse,json,sys
from pathlib import Path
from scrapy.crawler import CrawlerProcess
from scrapy import signals
from .anagrama import AnagramaSpider

def main():
    p=argparse.ArgumentParser();p.add_argument('--publisher',required=True);p.add_argument('--isbn',required=True);p.add_argument('--output',required=True);p.add_argument('--profile-input');args=p.parse_args()
    rows=[];process=CrawlerProcess({'LOG_ENABLED':False});crawler=process.create_crawler(AnagramaSpider)
    def collected(item,response,spider):rows.append(dict(item))
    crawler.signals.connect(collected,signal=signals.item_scraped)
    process.crawl(crawler,isbn=args.isbn,publisher=args.publisher,profile_input=args.profile_input);process.start()
    if len(rows)!=1:
        print(crawler.stats.get_value('extraction_error') or 'Extracción sin resultado; revisar HTTP o robots.txt',file=sys.stderr);return 2
    Path(args.output).write_text(json.dumps(rows[0],ensure_ascii=False));return 0
if __name__=='__main__':sys.exit(main())
