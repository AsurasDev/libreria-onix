"""Regresiones de la issue #2 (B1 y B2) en el inicio de la tienda.

B1: la introducción del inicio (.hero__sub) quedaba con opacity 0 y
translateY(40px) en el primer encuadre de escritorio hasta desplazar 220 px.
B2: next/font descargaba Bricolage Grotesque y Newsreader sin el eje óptico
opsz que carga el diseño original; los títulos grandes medían ~13 % más.

No dependen de datos de catálogo: miden marca, estructura y fuentes servidas
por la tienda. No sustituyen la comparación por píxeles contra el original.
"""
import re

import pytest
from playwright.sync_api import expect

BASE = 'https://storefront-tls:8443'
pytestmark = [pytest.mark.e2e, pytest.mark.smoke, pytest.mark.services('storefront', 'medusa')]

VIEWPORTS = [(1280, 900), (390, 844)]
ESSENTIAL = ['.hero__eyebrow', '.hero__title', '.hero__sub', '.hero__sub p', '.hero__meta']

# Suma de anchuras de los caracteres de «Literaria» (peso 800, tracking
# -0.045em, "wdth" 100) medida con las CSS2 de Google del diseño original
# (opsz 12..96). Evidencia: .local-quality/issue-fixes-20261101/claude/fidelity.
# Sin el eje opsz la misma regla da 1056.36 y 321.91 (≈ +13 %).
REFERENCE_WIDTHS = {281.6: 933.31, 85.8: 289.05}
TOLERANCE = 0.02

MEASURE = '''async ({selector, text, size, weight, settings}) => {
  await document.fonts.ready;
  const source = document.querySelector(selector);
  // Load the served primary face, not next/font's local Arial fallback.
  // Linux does not install Arial; FontFaceSet.load rejects that optional face.
  const family = getComputedStyle(source).fontFamily.split(',')[0];
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = `position:absolute;left:0;top:0;visibility:hidden;white-space:nowrap;
    font-family:${family};font-size:${size}px;font-weight:${weight};letter-spacing:-0.045em;
    font-style:normal;font-variation-settings:${settings}`;
  for (const ch of text) {
    const span = document.createElement('span');
    span.style.display = 'inline-block';
    span.textContent = ch;
    probe.appendChild(span);
  }
  document.body.appendChild(probe);
  await document.fonts.load(`${weight} ${size}px ${family}`, text);
  const width = Array.from(probe.children).reduce((sum, el) => sum + el.getBoundingClientRect().width, 0);
  probe.remove();
  return width;
}'''


def open_home(browser, browser_context_args, width, height, motion):
    context = browser.new_context(**{**browser_context_args, 'viewport': {'width': width, 'height': height}, 'reduced_motion': motion})
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE + '/')
    page.evaluate('document.fonts.ready')
    return context, page, errors


@pytest.mark.smoke
@pytest.mark.parametrize('motion', ['no-preference', 'reduce'])
@pytest.mark.parametrize('width,height', VIEWPORTS)
def test_home_intro_visible_in_first_frame_without_scroll(browser, browser_context_args, width, height, motion):
    context, page, errors = open_home(browser, browser_context_args, width, height, motion)
    try:
        sub = page.locator('.hero__sub')
        expect(sub).to_have_attribute('class', re.compile(r'(^|\s)is-visible(\s|$)'), timeout=5000)
        # The reveal transition lasts ≤ 2.5 s; wait for its final state.
        page.wait_for_function(
            '''() => { const s = getComputedStyle(document.querySelector('.hero__sub'));
              return s.opacity === '1' && (s.transform === 'none' || s.transform === 'matrix(1, 0, 0, 1, 0, 0)') }''',
            timeout=5000,
        )
        state = page.evaluate('''(selectors) => ({
          scrollY: scrollY, innerHeight: innerHeight, innerWidth: innerWidth,
          boxes: selectors.map(sel => { const e = document.querySelector(sel); const r = e.getBoundingClientRect();
            let opacity = 1; for (let n = e; n && n.nodeType === 1; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
            return {sel, top: r.top, bottom: r.bottom, left: r.left, right: r.right, opacity, text: e.innerText.trim()} })
        })''', ESSENTIAL)
        assert state['scrollY'] == 0
        for box in state['boxes']:
            assert box['text'], f'{box["sel"]} sin texto'
            assert box['opacity'] == 1, f'{box["sel"]} con opacidad {box["opacity"]} sin desplazar'
            assert box['top'] >= 0 and box['bottom'] <= state['innerHeight'] + 0.5, f'{box["sel"]} fuera del primer encuadre: {box}'
            assert box['left'] >= -0.5 and box['right'] <= state['innerWidth'] + 0.5, f'{box["sel"]} desborda horizontalmente: {box}'
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        assert not errors, 'Excepciones JavaScript en el navegador: ' + str(errors)
    finally:
        context.close()



def test_mobile_menu_waits_for_javascript_and_opens_on_first_ready_tap(page):
    """Delay real client assets, never replace an own service response.

    The server-rendered menu used to accept and lose taps before React attached
    its handler. Once the original files arrive, one ready tap must open it.
    """
    page.set_viewport_size({'width': 390, 'height': 844})
    chunks = re.compile(r'.*/_next/static/chunks/.*\.js(?:\?.*)?$')
    pending = []

    def hold(route):
        pending.append(route)

    page.route(chunks, hold)
    try:
        page.goto(BASE + '/', wait_until='commit')
        menu = page.locator('button.nav__menu')
        expect(menu).to_have_text('Menú')
        expect(menu).to_be_visible()
        expect(menu).to_be_disabled()
        expect(menu).to_have_attribute('aria-expanded', 'false')
        assert pending, 'La prueba debe haber retrasado los assets reales de React'
    finally:
        # Continue with the original server bytes, then let subsequent chunks pass.
        for route in list(pending):
            route.continue_()
        page.unroute(chunks, hold)

    expect(menu).to_be_enabled(timeout=15000)
    menu.click()
    nav = page.get_by_role('navigation', name='Principal')
    expect(menu).to_have_attribute('aria-expanded', 'true')
    expect(nav.get_by_role('link', name='Autores', exact=True)).to_be_visible()
    page.keyboard.press('Escape')
    expect(menu).to_have_attribute('aria-expanded', 'false')
    expect(menu).to_be_focused()


def test_home_fonts_ready_with_optical_size_axis(browser, browser_context_args):
    context, page, errors = open_home(browser, browser_context_args, 1280, 900, 'reduce')
    try:
        faces = page.evaluate('''async () => { await document.fonts.ready;
          return Array.from(document.fonts).filter(f => f.status === 'loaded').map(f => f.family.replace(/["']/g, '')) }''')
        for family in ('Bricolage Grotesque', 'Newsreader'):
            assert any(family in face for face in faces), f'{family} no está cargada: {sorted(set(faces))}'
        families = page.evaluate('''() => ['.hero__title', '.hero__sub p'].map(s => getComputedStyle(document.querySelector(s)).fontFamily)''')
        assert 'Bricolage Grotesque' in families[0] and 'Newsreader' in families[1], families

        # The axis must exist in the served files: forcing opsz has to change the
        # advance widths. Without it both extremes measure the same.
        def width(selector, text, size, weight, settings):
            return page.evaluate(MEASURE, {'selector': selector, 'text': text, 'size': size, 'weight': weight, 'settings': settings})
        display_small = width('.hero__title', 'Literaria', 120, 800, '"wdth" 100, "opsz" 12')
        display_large = width('.hero__title', 'Literaria', 120, 800, '"wdth" 100, "opsz" 96')
        assert display_large < display_small * 0.97, f'Bricolage sin eje opsz: {display_small} vs {display_large}'
        serif_small = width('.hero__sub p', 'Una librería para leer despacio', 40, 400, '"opsz" 6')
        serif_large = width('.hero__sub p', 'Una librería para leer despacio', 40, 400, '"opsz" 72')
        assert abs(serif_small - serif_large) > serif_small * 0.02, f'Newsreader sin eje opsz: {serif_small} vs {serif_large}'

        # Same CSS as the hero title must give the original metrics (optical sizing auto).
        for size, expected in REFERENCE_WIDTHS.items():
            measured = width('.hero__title', 'Literaria', size, 800, '"wdth" 100')
            assert abs(measured - expected) <= expected * TOLERANCE, f'«Literaria» a {size}px mide {measured:.2f}px; original {expected}px'
        assert not errors, 'Excepciones JavaScript en el navegador: ' + str(errors)
    finally:
        context.close()
