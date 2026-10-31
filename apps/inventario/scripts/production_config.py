import os,json,socket,time
from pathlib import Path
for host,port in [(os.environ['DB_HOST'],3306),(os.environ['REDIS_HOST'],6379)]:
    for attempt in range(90):
        try:
            with socket.create_connection((host,port),timeout=3):break
        except OSError:
            if attempt==89:raise
            time.sleep(2)
p=Path('sites/common_site_config.json');cfg=json.loads(p.read_text()) if p.exists() else {}
redis='redis://:'+os.environ['REDIS_PASSWORD']+'@'+os.environ['REDIS_HOST']+':6379'
cfg.update(db_host=os.environ['DB_HOST'],db_port=3306,redis_cache=redis+'/0',redis_queue=redis+'/1',redis_socketio=redis+'/1',socketio_port=9000,default_site='frontend',serve_default_site=True,developer_mode=0)
if os.environ.get('RAILWAY_PUBLIC_DOMAIN'):
    # Background inventory jobs have no HTTP request from which to infer the
    # public origin. Uploaded copy photographs must remain reachable by shoppers.
    cfg['host_name']='https://'+os.environ['RAILWAY_PUBLIC_DOMAIN']
p.write_text(json.dumps(cfg));p.chmod(0o600)
