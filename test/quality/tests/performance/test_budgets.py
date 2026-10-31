import concurrent.futures,json,time,statistics
import pytest,requests
from playwright.sync_api import expect
from conftest import ROOT,STATE

BUDGET=json.loads((ROOT/'test/quality/budgets.json').read_text())
pytestmark=[pytest.mark.performance,pytest.mark.services('storefront','medusa')]
BASE='http://storefront:8000'


def save(name,data):
    path=STATE/'reports/performance';path.mkdir(exist_ok=True,parents=True)
    (path/(name+'.json')).write_text(json.dumps(data,indent=2))


def timed(path):
    start=time.perf_counter();response=requests.get(BASE+path,timeout=30)
    return {'path':path,'ms':(time.perf_counter()-start)*1000,'status':response.status_code,'bytes':len(response.content)}


@pytest.mark.smoke
def test_payload_and_warm_http_latency(medusa):
    rows=[]
    for path,budget in [('/coleccion/todos',BUDGET['payload']['catalog_decoded_bytes']),('/busqueda?q=Atlas',BUDGET['payload']['search_decoded_bytes'])]:
        assert timed(path)['status']==200 # explicit warm-up
        samples=[timed(path) for _ in range(BUDGET['http']['samples'])]
        rows+=samples
        assert all(s['status']==200 and s['bytes']<budget for s in samples),f'Payload excedido: {path}'
        assert max(s['ms'] for s in samples)<=BUDGET['http']['p95_ms']
    content=medusa.request('/admin/book-content/search',params={'q':'brújula de tinta'})
    assert len(content.content)<BUDGET['payload']['content_search_bytes']
    save('http',rows)


@pytest.mark.smoke
def test_concurrent_navigation_has_no_errors():
    paths=['/','/coleccion/todos','/busqueda?q=Atlas']*2
    with concurrent.futures.ThreadPoolExecutor(max_workers=BUDGET['http']['concurrency']) as pool:results=list(pool.map(timed,paths))
    save('concurrency',results)
    assert sum(r['status']!=200 for r in results)==BUDGET['http']['max_errors']
    assert max(r['ms'] for r in results)<BUDGET['http']['p95_ms']


PERF_SCRIPT='''window.__qualityPerf={lcp:0,cls:0};
new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__qualityPerf.lcp=entry.startTime}).observe({type:'largest-contentful-paint',buffered:true});
new PerformanceObserver(list=>{for(const entry of list.getEntries())if(!entry.hadRecentInput)window.__qualityPerf.cls+=entry.value}).observe({type:'layout-shift',buffered:true});'''

@pytest.mark.smoke
@pytest.mark.parametrize('mobile',[False,True],ids=['desktop','mobile'])
def test_browser_loading_and_search_interaction(page,fixture,mobile):
    if mobile:page.set_viewport_size({'width':390,'height':844})
    page.add_init_script(PERF_SCRIPT)
    page.goto('https://storefront-tls:8443'+'/coleccion/todos')
    expect(page.get_by_role('heading',level=1)).to_be_visible()
    page.evaluate('document.fonts.ready')
    page.wait_for_load_state('networkidle')
    page.locator('img').evaluate_all('(images)=>Promise.all(images.filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{})))')
    page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
    page.wait_for_function('window.__qualityPerf.lcp>0')
    metrics=page.evaluate('({ ...window.__qualityPerf, navigation:performance.getEntriesByType("navigation")[0].toJSON() })')
    assert metrics['lcp']<=BUDGET['browser']['mobile_lcp_ms' if mobile else 'desktop_lcp_ms']
    assert metrics['cls']<=BUDGET['browser']['cls']
    page.goto('https://storefront-tls:8443'+'/busqueda')
    search=page.get_by_role('textbox',name='Busca lo que quieras')
    start=time.perf_counter();search.fill(fixture['books'][0]['isbn13'])
    expect(page.locator('.book-row')).to_have_count(1)
    elapsed=(time.perf_counter()-start)*1000
    assert elapsed<BUDGET['browser']['search_response_ms']
    save('mobile' if mobile else 'desktop',{'metrics':metrics,'search_response_ms':elapsed})
