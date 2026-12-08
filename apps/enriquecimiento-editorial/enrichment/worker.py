import argparse,json,os,signal,subprocess,sys,tempfile,time,uuid
from datetime import datetime,timezone,timedelta
from pathlib import Path
from .abada import provision_abada_mapping
from .directus import Directus
from .anagrama import normalize,isbn13
from .onix import write_onix,eq

STOP=False
CHILD=None

def now():return datetime.now(timezone.utc).isoformat()
def stop(signum,frame):
    global STOP
    STOP=True
    if CHILD and CHILD.poll() is None:CHILD.terminate()

class Interrupted(Exception):pass

def apply_supplier_date(data,row):
    # Fallback is limited to providers whose site omits the date and to the exact validated source ISBN.
    if data.get('publisher_key') not in {'impedimenta','abada'} or data.get('publication_date'):return
    source=row.get('source_metadata') or {}
    if not isinstance(source,dict):return
    if normalize(source.get('EDITORIAL',''))!=normalize(row['publisher']):return
    try:
        if isbn13(source.get('EAN',''))!=isbn13(row['isbn13']) or isbn13(data['isbn13'])!=isbn13(row['isbn13']):return
        published=datetime.strptime(str(source.get('FECHA_EDICION','')).strip(),'%d-%m-%Y').date()
    except (ValueError,TypeError):return
    if published.year<1900:return  # Celesa occasionally exports placeholder years such as 0101.
    data.update(publication_date=published.isoformat(),publication_date_precision='day',publication_date_source='Celesa: FECHA_EDICION',publication_date_source_import=row.get('erp_import'))

def matching_mapping(mappings,publisher):
    matches=[m for m in mappings if normalize(m['publisher_text'])==normalize(publisher)]
    if len(matches)!=1:raise ValueError('No hay un único extractor configurado para la editorial')
    if matches[0]['script_key'] not in {'anagrama_v1','asteroide_v1','periferica_v1','acantilado_v1','impedimenta_v1','seix_barral_v1','trotta_v1','abada_v1'}:raise ValueError('Extractor no instalado')
    return matches[0]

def interrupted_records(api):
    cutoff=(datetime.now(timezone.utc)-timedelta(minutes=10)).isoformat()
    stale=api.rows('pending_books',{'_and':[{'extraction_status':{'_eq':'processing'}},{'_or':[{'heartbeat_at':{'_lt':cutoff}},{'heartbeat_at':{'_null':True}}]}]},limit=100)
    for row in stale:
        message='Proceso interrumpido: se perdió la señal del ejecutor. Cambia el estado a Pendiente para reintentar.'
        api.patch('pending_books',row['id'],{'extraction_status':'interrupted','finished_at':now(),'result_message':message})
        if row.get('run_id'):api.patch('book_extraction_runs',row['run_id'],{'status':'interrupted','finished_at':now(),'message':message})
    return len(stale)

def process_one(api,row,mapping):
    global CHILD
    run_id=str(uuid.uuid4());started=now();pending_id=row['id'];data=None;book_id=None
    api.call('/items/book_extraction_runs','POST',{'id':run_id,'pending_id':pending_id,'isbn13':row['isbn13'],'publisher':row['publisher'],'script_key':mapping['script_key'],'status':'processing','started_at':started})
    api.patch('pending_books',pending_id,{'extraction_status':'processing','run_id':run_id,'attempt_count':int(row.get('attempt_count') or 0)+1,'started_at':started,'heartbeat_at':started,'finished_at':None,'result_message':'Consultando la web de la editorial.'})
    def owned():
        current=api.call('/items/pending_books/'+pending_id)
        if current.get('run_id')!=run_id or current.get('extraction_status')!='processing':raise Interrupted('La ejecución fue detenida o reemplazada desde Directus.')
        if STOP:raise Interrupted('El servicio fue detenido durante la extracción.')
    try:
        owned();isbn13(row['isbn13'])
        with tempfile.TemporaryDirectory() as tmp:
            target=Path(tmp)/'book.json'
            with open(Path(tmp)/'stderr.log','w+') as errors:
                CHILD=subprocess.Popen([sys.executable,'-m','enrichment.scrape','--publisher',row['publisher'],'--isbn',row['isbn13'],*(['--title',row['source_title']] if row.get('source_title') else []),'--output',str(target)],stdout=subprocess.DEVNULL,stderr=errors)
                begin=time.monotonic();heartbeat=begin
                while CHILD.poll() is None:
                    owned()
                    if time.monotonic()-begin>300:raise Interrupted('Se alcanzó el tiempo máximo de extracción (300 segundos).')
                    if time.monotonic()-heartbeat>=20:
                        api.patch('pending_books',pending_id,{'heartbeat_at':now()});heartbeat=time.monotonic()
                    time.sleep(1)
                owned()
                if CHILD.returncode:
                    errors.seek(0);raise RuntimeError((errors.read() or 'El extractor no devolvió información')[-1500:])
            data=json.loads(target.read_text())
        owned()
        apply_supplier_date(data,row)
        api.patch('pending_books',pending_id,{'heartbeat_at':now(),'source_url':data['source_url'],'extracted_data':data,'result_message':'Guardando los datos ONIX.'})
        book_id=write_onix(api,data)
        owned()
        if os.environ.get('AUTO_APPROVE_METADATA')=='1':
            missing=[key for key in ['title','authors','synopsis','cover_url','page_count','publication_date','product_form'] if not data.get(key)]
            if missing:raise ValueError('Metadatos esenciales ausentes: '+', '.join(missing))
            # Storefront still blocks until this attempt and all integrations complete.
            api.patch('books',book_id,{'catalog_status':'published','active':True})
        status='completed';message=('Metadatos ONIX completos y aprobados. La tienda exige además precio y disponibilidad confirmados en ERPNext.' if os.environ.get('AUTO_APPROVE_METADATA')=='1' else 'Información ONIX guardada. Libro en su estado editorial actual; los nuevos quedan en borrador.')
        incomplete=[p['name'] for p in data.get('authors',[]) if p.get('profile_status') in ('partial','error')]
        if incomplete:message+=' Perfiles de autor pendientes o incompletos: '+', '.join(incomplete)+'.'
    except Interrupted as exc:status='interrupted';message=str(exc)
    except Exception as exc:status='error';message=str(exc)[:1800]
    finally:
        if CHILD and CHILD.poll() is None:
            CHILD.terminate()
            try:CHILD.wait(timeout=5)
            except subprocess.TimeoutExpired:CHILD.kill();CHILD.wait()
        CHILD=None
    end=now()
    api.patch('book_extraction_runs',run_id,{'status':status,'finished_at':end,'message':message,'book_id':book_id,'source_url':data.get('source_url') if data else None,'extracted_data':data})
    current=api.call('/items/pending_books/'+pending_id)
    if current.get('run_id')==run_id and current.get('extraction_status')=='processing':
        api.patch('pending_books',pending_id,{'extraction_status':status,'finished_at':end,'heartbeat_at':end,'result_message':message,**({'book_id':book_id} if book_id else {})})
    print(json.dumps({'isbn':row['isbn13'],'status':status,'run_id':run_id},ensure_ascii=False),flush=True)
    return status

def backfill_authors(api,row):
    """Enrich existing ONIX data without changing the book's publication gate."""
    data=row.get('extracted_data') or {}
    if not isinstance(data,dict) or not data.get('authors') or data.get('author_profiles_version'):return
    run_id=str(uuid.uuid4());started=now()
    api.call('/items/book_extraction_runs','POST',{'id':run_id,'pending_id':row['id'],'isbn13':row['isbn13'],'publisher':row['publisher'],'script_key':{'LIBROS DEL ASTEROIDE':'asteroide_v1','PERIFERICA':'periferica_v1','ACANTILADO -':'acantilado_v1','ACANTILADO':'acantilado_v1','IMPEDIMENTA':'impedimenta_v1','SEIX BARRAL':'seix_barral_v1','TROTTA':'trotta_v1','EDITORIAL TROTTA':'trotta_v1','ABADA':'abada_v1','ABADA EDITORES':'abada_v1'}.get(normalize(row['publisher']),'anagrama_v1'),'status':'processing','started_at':started,'message':'Actualizando perfiles de autores.'})
    status='completed';message='Perfiles de autores actualizados.'
    try:
        with tempfile.TemporaryDirectory() as tmp:
            source=Path(tmp)/'source.json';target=Path(tmp)/'result.json';source.write_text(json.dumps(data))
            subprocess.run([sys.executable,'-m','enrichment.scrape','--publisher',row['publisher'],'--isbn',row['isbn13'],'--profile-input',str(source),'--output',str(target)],check=True,timeout=300,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            data=json.loads(target.read_text())
        write_onix(api,data)
        incomplete=[p['name'] for p in data['authors'] if p.get('profile_status')!='completed']
        if incomplete:message+=' Sin perfil completo en la fuente: '+', '.join(incomplete)+'.'
        api.patch('pending_books',row['id'],{'extracted_data':data,'result_message':message})
    except Exception as error:
        status='error';message='Perfiles de autores: '+str(error)[:1000]
    api.patch('book_extraction_runs',run_id,{'status':status,'finished_at':now(),'message':message,'extracted_data':data,'book_id':row.get('book_id')})
    print(json.dumps({'author_backfill':row['isbn13'],'status':status,'message':message},ensure_ascii=False),flush=True)


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--once',action='store_true');parser.add_argument('--isbn');parser.add_argument('--publisher');args=parser.parse_args()
    if bool(args.isbn)!=bool(args.publisher):parser.error('Usa --publisher y --isbn juntos')
    signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
    # Scraper subprocesses only need the worker credentials.
    deploy_token = os.environ.pop('ABADA_DEPLOY_DIRECTUS_TOKEN', None)
    api=Directus();last_recovery=0;author_backlog=None
    if not args.once and not args.isbn:
        if deploy_token:
            try:
                provision_abada_mapping(Directus(token=deploy_token))
            except (RuntimeError, ValueError) as error:
                print(json.dumps({'status': 'abada_mapping_failed', 'message': str(error)}, ensure_ascii=False), flush=True)
                return 1
            print(json.dumps({'status': 'abada_mapping_ready'}), flush=True)
        else:
            print(json.dumps({'status': 'abada_mapping_skipped', 'reason': 'ABADA_DEPLOY_DIRECTUS_TOKEN ausente'}), flush=True)
        from http.server import BaseHTTPRequestHandler,HTTPServer
        from threading import Thread
        class Health(BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200 if self.path=='/health' else 404);self.end_headers();self.wfile.write(b'{"ok":true}')
            def log_message(self,*args):pass
        server=HTTPServer(('0.0.0.0',int(os.environ.get('PORT','8080'))),Health)
        Thread(target=server.serve_forever,daemon=True).start()
    while not STOP:
        try:
            if time.monotonic()-last_recovery>60:interrupted_records(api);last_recovery=time.monotonic()
            mappings=api.rows('publisher_extractors',eq(enabled=True))
            if not args.once and not args.isbn and any(m.get('script_key')=='seix_barral_v1' for m in mappings):
                from .seix_catalogue import ensure_refresh
                ensure_refresh()
            if not args.once and not args.isbn:
                if author_backlog is None:
                    old=api.rows('pending_books',eq(extraction_status='completed'),sort='date_created,isbn13',fields='id,isbn13,publisher,book_id,extracted_data')
                    author_backlog=[r for r in old if isinstance(r.get('extracted_data'),dict) and r['extracted_data'].get('authors') and not r['extracted_data'].get('author_profiles_version')]
                if author_backlog:
                    candidate=author_backlog.pop(0)
                    try:matching_mapping(mappings,candidate['publisher'])
                    except ValueError:pass
                    else:backfill_authors(api,candidate)

            if args.isbn:
                row=api.rows('pending_books',eq(isbn13=isbn13(args.isbn)),limit=1)
                if not row:raise ValueError('ISBN no encontrado en la colección pendiente')
                if row[0].get('extraction_status')=='processing':raise ValueError('Este ISBN ya tiene una extracción en curso')
                if normalize(row[0]['publisher'])!=normalize(args.publisher):raise ValueError('La editorial no coincide con el pendiente')
                rows=row
            else:
                # Normalize plain-text publisher names without executing table contents.
                rows=api.rows('pending_books',eq(extraction_status='pending'),sort='date_created,isbn13',fields='id,isbn13,publisher,attempt_count,source_title,source_metadata,erp_import',limit=-1)
            selected=None
            for row in rows:
                try:mapping=matching_mapping(mappings,row['publisher'])
                except ValueError:continue
                selected=(row,mapping);break
            if selected:
                status=process_one(api,*selected)
                if args.once or args.isbn:return 0 if status=='completed' else 1
            elif args.once or args.isbn:
                raise ValueError('No hay un extractor activo para esta editorial o no hay pendientes')
            time.sleep(int(os.environ.get('POLL_SECONDS','10')))
        except Exception as exc:
            print(json.dumps({'status':'worker_error','message':str(exc)[:500]},ensure_ascii=False),flush=True)
            if args.once or args.isbn:return 1
            time.sleep(10)
    return 0
if __name__=='__main__':sys.exit(main())
