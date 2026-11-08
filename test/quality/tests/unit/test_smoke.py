"""verify-smoke against a real local HTTP server: GET only, exact commit, extra checks."""
import importlib.util, json, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import pytest

ROOT=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
spec=importlib.util.spec_from_file_location('smoke',ROOT/'.agent-workflow/smoke.py')
smoke=importlib.util.module_from_spec(spec);spec.loader.exec_module(smoke)
COMMIT='9d410b7c0ffee1234567890abcdef1234567890'


@pytest.fixture
def server():
    routes={}
    methods=[]

    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*args):pass
        def do_GET(self):
            methods.append('GET')
            status,body=routes.get(self.path,(404,''))
            data=body if isinstance(body,str) else json.dumps(body)
            self.send_response(status);self.end_headers();self.wfile.write(data.encode())
        def do_POST(self):
            methods.append('POST');self.send_response(405);self.end_headers()

    httpd=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    thread=threading.Thread(target=httpd.serve_forever,daemon=True);thread.start()
    yield f'http://127.0.0.1:{httpd.server_port}',routes,methods
    httpd.shutdown()


def run(base,*extra):
    return smoke.main(['--base-url',base,'--expected-commit',COMMIT,'--retries','1','--interval','0','--timeout','2',*extra])


def test_healthy_service_with_the_expected_commit_passes_using_get_only(server,capsys):
    base,routes,methods=server
    routes.update({'/health':(200,{'status':'ok'}),'/version':(200,{'commit':COMMIT}),'/store/products':(200,'[]')})
    assert run(base,'--check','/store/products')==0
    assert set(methods)=={'GET'}
    assert 'verify-smoke passed' in capsys.readouterr().out


@pytest.mark.parametrize('routes,message',[
    ({'/health':(500,'')},'/health returned 500'),
    ({'/health':(200,{'status':'degraded'})},"status is 'degraded'"),
    ({'/health':(200,'OK'),'/version':(404,'')},'/version returned 404'),
    ({'/health':(200,'OK'),'/version':(200,'not json')},'not JSON'),
    ({'/health':(200,'OK'),'/version':(200,{'environment':'production'})},'no commit field'),
    ({'/health':(200,'OK'),'/version':(200,{'commit':'0000000deadbeef'})},'does not match'),
    ({'/health':(200,'OK'),'/version':(200,{'sha':COMMIT[:7]})},'missing'),
])
def test_failures_are_reported_as_verify_fail(server,capsys,routes,message):
    base,current,_=server
    current.update(routes)
    code=run(base,'--check','/missing')
    out=capsys.readouterr().out
    assert code==1 and 'VERIFY_FAIL' in out and message in out


def test_missing_base_url_or_bad_scheme_is_verify_env(capsys):
    assert smoke.main(['--base-url','','--expected-commit',COMMIT])==1
    assert smoke.main(['--base-url','ftp://x','--expected-commit',COMMIT])==1
    assert capsys.readouterr().out.count('VERIFY_ENV')==2


@pytest.mark.parametrize('deployed,expected,same',[
    (COMMIT,COMMIT[:7],True),(COMMIT[:7],COMMIT,True),(COMMIT.upper(),COMMIT,True),
    ('abc123',COMMIT,False),(COMMIT,'',False),('0000000',COMMIT,False),
])
def test_commit_comparison(deployed,expected,same):
    assert smoke.same_commit(deployed,expected) is same
