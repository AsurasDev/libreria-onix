import json, os, re, time
from pathlib import Path
from urllib.parse import urlsplit
import pytest, requests

ROOT=Path('/workspace') if Path('/workspace/quality').exists() else next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
STATE=ROOT/'.local-quality'


def pytest_addoption(parser):
    parser.addoption('--update-visuals', action='store_true', help='Actualizar referencias explícitamente; prohibido en CI')
    parser.addoption('--impact-services', default='')
    parser.addoption('--integration-path', default='core')


def pytest_configure(config):
    config.addinivalue_line('markers','services(*names): servicios reales requeridos por la prueba')
    if config.getoption('--update-visuals') and os.environ.get('CI'):
        raise pytest.UsageError('CI no puede aprobar referencias visuales nuevas')


def pytest_collection_modifyitems(config, items):
    path=config.getoption('--integration-path')
    allowed={
        'core':{'directus','medusa','storefront'},
        'directus-medusa':{'directus','medusa'},
        'medusa-storefront':{'directus','medusa','storefront'},
        'directus-akeneo':{'directus','akeneo','onix-sync'},
        'catalog':{'directus','akeneo','onix-sync','medusa','storefront'},
        'erp-medusa':{'directus','medusa','erpnext'},
        'impact':set(config.getoption('--impact-services').split(',')) if path == 'impact' else set(),
        'full':{'directus','akeneo','onix-sync','medusa','storefront','erpnext','n8n'},
    }[path]
    selected, deselected=[],[]
    for item in items:
        needs=set().union(*(set(mark.args) for mark in item.iter_markers('services')))
        (selected if needs<=allowed else deselected).append(item)
    config.hook.pytest_deselected(items=deselected)
    items[:]=selected


class API:
    def __init__(self, url, token=None, headers=None):
        parsed=urlsplit(url)
        if os.environ.get('TEST_TARGET')!='docker-local-only' or parsed.scheme!='http' or parsed.hostname not in {'directus','medusa','storefront','akeneo','erpnext','onix-sync','n8n'}:
            raise RuntimeError('Las pruebas solo aceptan servicios del Compose local, nunca producción')
        self.url=url
        self.session=requests.Session()
        self.session.headers.update({'Accept':'application/json', **(headers or {})})
        if token:self.session.headers['Authorization']='Bearer '+token
    def request(self, path, method='GET', expected=200, **kwargs):
        if not path.startswith('/') or path.startswith('//'):raise ValueError('Ruta de API inválida')
        response=self.session.request(method,self.url+path,timeout=30,**kwargs)
        assert response.status_code==expected, f'{method} {self.url}{path.split("?")[0]}: HTTP {response.status_code}, esperado {expected}'
        return response
    def json(self,path,**kwargs):return self.request(path,**kwargs).json()


@pytest.fixture(scope='session')
def fixture():
    data=json.loads((STATE/'fixture.json').read_text())
    assert data['books'] and data['customer_id'], 'Faltan fixtures reales; ejecutar make qa-up'
    return data


@pytest.fixture(scope='session')
def source_books():return json.loads((STATE/'source.json').read_text())


@pytest.fixture(scope='session')
def directus():
    client=API('http://directus:8055')
    token=client.json('/auth/login',method='POST',json={'email':'admin@example.com','password':'Quality-Directus-local-2026!'})['data']['access_token']
    return API(client.url,token)


@pytest.fixture(scope='session')
def medusa():
    client=API('http://medusa:9000')
    token=client.json('/auth/user/emailpass',method='POST',json={'email':'admin@example.com','password':'Quality-Medusa-local-2026!'})['token']
    return API(client.url,token)


@pytest.fixture(scope='session')
def store(fixture):return API('http://medusa:9000',headers={'x-publishable-api-key':fixture['publishable_key']})


@pytest.fixture(scope='session')
def customer(fixture):return API('http://medusa:9000',fixture['customer_token'],{'x-publishable-api-key':fixture['publishable_key']})


@pytest.fixture(scope='session')
def browser_context_args(browser_context_args):
    return {**browser_context_args,'viewport':{'width':1280,'height':900},'locale':'es-CO','timezone_id':'America/Bogota','ignore_https_errors':True,'reduced_motion':'reduce','device_scale_factor':1}


@pytest.fixture(autouse=True)
def page_errors(request):
    if 'page' not in request.fixturenames:
        yield
        return
    page=request.getfixturevalue('page')
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    yield
    assert not errors, 'Excepciones JavaScript en el navegador: '+str(errors)


def eventually(read, check, timeout=90):
    until=time.monotonic()+timeout
    while True:
        try:
            result=read();check(result);return result
        except (AssertionError,requests.RequestException) as error:
            if time.monotonic()>=until:raise AssertionError('No se observó la propagación esperada') from error
            time.sleep(.5)


@pytest.fixture
def wait_for():return eventually

@pytest.fixture(scope='session')
def akeneo():
    secrets=json.loads((STATE/'runtime.json').read_text())
    client=API('http://akeneo:8080')
    data=client.json('/api/oauth/v1/token',method='POST',auth=(secrets['QA_AK_CLIENT_ID'],secrets['QA_AK_CLIENT_SECRET']),json={'grant_type':'password','username':'admin','password':'Quality-Akeneo-local-2026!'})
    return API(client.url,data['access_token'])


@pytest.fixture(scope='session')
def onix_sync():return API('http://onix-sync:3000','quality-local-sync-secret')


@pytest.fixture(scope='session')
def erp():return API('http://erpnext:8080',headers={'Authorization':'token quality-erp-key:quality-erp-api-secret-local-only','Host':'frontend'})
