import json, shutil, os
from pathlib import Path
import pytest
from playwright.sync_api import expect
from conftest import ROOT, STATE
from quality.visual import compare

pytestmark=[pytest.mark.visual,pytest.mark.services('storefront','medusa')]

@pytest.mark.smoke
@pytest.mark.parametrize('viewport',[{'width':1280,'height':900},{'width':390,'height':844}],ids=['desktop','mobile'])
@pytest.mark.parametrize('name,path',[('home','/'),('catalog','/coleccion/todos'),('search','/busqueda?q=Atlas'),('cart','/bolsa'),('product',None)])
def test_visual_page(page,request,fixture,viewport,name,path):
    page.set_viewport_size(viewport)
    if path is None:
        page.goto('https://storefront-tls:8443/busqueda?q='+fixture['books'][0]['isbn13'])
        link=page.locator('.book-row').filter(has_text=fixture['books'][0]['title']).locator('.book-row__link')
        href=link.get_attribute('href')
        assert href and href.startswith('/producto/')
        link.click()
        # A cold product render can exceed the 5 s assertion budget: wait for the
        # client navigation itself, so the heading check never sees the search page.
        page.wait_for_url('**'+href)
    elif name=='search':
        # The visual state must not race the analytics write triggered by the
        # initial query. The POST contract is covered separately; here the GET
        # must keep returning the pristine catalog suggestions from the fixture.
        def stable_search_insights(route):
            if route.request.method=='POST':
                route.fulfill(status=200,content_type='application/json',body='{"counted":false}')
            else:
                route.continue_()
        page.route('**/api/frequent-searches',stable_search_insights)
        with page.expect_response(lambda r:'/api/frequent-searches' in r.url and r.request.method=='GET') as response:
            page.goto('https://storefront-tls:8443'+path)
        assert response.value.status==200
        suggestions=response.value.json()['terms']
        assert suggestions
        expect(page.locator('.page-busqueda .footer-find__chips button')).to_have_count(len(suggestions))
    else:page.goto('https://storefront-tls:8443'+path)
    if name=='search':expect(page.get_by_role('textbox',name='Busca lo que quieras')).to_be_visible()
    else:expect(page.get_by_role('heading',level=1)).to_be_visible()
    page.wait_for_load_state('networkidle')
    page.evaluate('document.fonts.ready')
    page.locator('img').evaluate_all('(images)=>Promise.all(images.filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{})))')
    # The custom mouse cursor is presentation tied to pointer position, not content.
    page.add_style_tag(content='.cursor, .cursor-dot, .cursor-label { visibility:hidden !important; }')
    target=f'{name}-{viewport["width"]}x{viewport["height"]}.png'
    output=ROOT/Path(os.environ.get('QUALITY_REPORT_DIR','.local-quality/reports'))/'visual'/target
    output.parent.mkdir(parents=True,exist_ok=True)
    # Playwright disables CSS animations; SVG/SMIL has its own clock.
    page.locator('svg').evaluate_all('(svgs)=>{for(const svg of svgs){svg.pauseAnimations?.();svg.setCurrentTime?.(0)}}')
    page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))')
    page.mouse.move(0,0)
    page.screenshot(path=str(output),animations='disabled',caret='hide')
    baseline=ROOT/'test/quality/baselines'/target
    if request.config.getoption('--update-visuals'):
        baseline.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(output,baseline)
        output.with_suffix('.diff.png').unlink(missing_ok=True)
    else:compare(output,baseline,output.with_suffix('.diff.png'))
