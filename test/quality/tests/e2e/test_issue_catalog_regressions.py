"""Regresiones #3 (pestaña de búsqueda obsoleta), #8 (estado del catálogo al volver
desde la ficha) y #9 (estado seleccionado accesible) sobre la tienda real del Compose.

Datos: únicamente los fixtures sembrados por test/quality/scripts/seed-medusa.cjs
(.local-quality/fixture.json). Sin catálogo real, sin mocks y sin omisiones: si falta
un dato, la prueba falla.
"""
import os
import re
from urllib.parse import parse_qs, urlsplit

import pytest
from playwright.sync_api import expect

BASE = 'https://storefront-tls:8443'
pytestmark = [pytest.mark.e2e, pytest.mark.smoke, pytest.mark.services('storefront', 'medusa')]

VIEWPORTS = {'escritorio': {'width': 1280, 'height': 900}, 'movil': {'width': 390, 'height': 844}}
# seed-medusa.cjs: los libros "importado" y "local" comparten editorial, género y formato.
SEED_PUBLISHER = 'Editorial de Pruebas'
SEED_GENRE = 'Ficción'
SEED_FORMAT = 'Libro impreso'
PRODUCT_URL = re.compile(r'/producto/[^/?#]+')


@pytest.fixture(autouse=True)
def docker_local_only():
    assert os.environ.get('TEST_TARGET') == 'docker-local-only', 'Solo se ejecuta contra el Compose quality'


@pytest.fixture(params=list(VIEWPORTS), ids=list(VIEWPORTS))
def viewport(request, page):
    page.set_viewport_size(VIEWPORTS[request.param])
    return request.param


def open_hydrated(page, path):
    page.goto(BASE + path)
    # Los controles se usan cuando React ya los controla (evita perder la primera acción).
    page.wait_for_load_state('networkidle')


def query(page):
    return parse_qs(urlsplit(page.url).query)


def test_search_tab_resets_when_new_query_only_matches_books(page, fixture, viewport):
    book = fixture['books'][0]
    open_hydrated(page, '/busqueda?q=' + book['author'])
    tabs = page.get_by_role('group', name='Filtrar resultados por tipo')
    expect(tabs).to_be_visible()
    todos = tabs.get_by_role('button', name=re.compile(r'^Todos \d+$'))
    autores = tabs.get_by_role('button', name=re.compile(r'^Autores \d+$'))
    libros = tabs.get_by_role('button', name=re.compile(r'^Libros \d+$'))
    # La consulta por autor del fixture produce autores (y su libro).
    expect(autores).to_be_enabled()
    expect(autores).not_to_have_accessible_name('Autores 0')
    expect(todos).to_have_attribute('aria-pressed', 'true')
    autores.click()
    expect(autores).to_have_attribute('aria-pressed', 'true')
    expect(todos).to_have_attribute('aria-pressed', 'false')
    expect(page.get_by_role('heading', name=re.compile(r'Autores'))).to_be_visible()
    expect(page.locator('.bus-books')).to_have_count(0)

    # Nueva consulta: el ISBN del fixture solo coincide con libros.
    search = page.get_by_role('textbox', name='Busca lo que quieras')
    search.fill(book['isbn13'])
    search.press('Enter')
    expect(page).to_have_url(re.compile(r'[?&]q=' + book['isbn13']))
    expect(autores).to_have_accessible_name('Autores 0')
    expect(autores).to_be_disabled()
    expect(autores).to_have_attribute('aria-pressed', 'false')
    expect(todos).to_have_attribute('aria-pressed', 'true')
    expect(todos).to_be_enabled()
    expect(libros).to_have_accessible_name('Libros 1')
    expect(libros).to_be_enabled()
    expect(tabs.locator('[aria-pressed="true"]')).to_have_count(1)
    row = page.locator('.book-row').filter(has_text=book['title'])
    expect(row).to_have_count(1)
    expect(row).to_be_visible()
    # La pestaña Libros sigue operativa con su estado expuesto.
    libros.click()
    expect(libros).to_have_attribute('aria-pressed', 'true')
    expect(row).to_be_visible()


def visible_titles(page):
    return page.locator('.book-row .book-row__link').all_inner_texts()


def test_catalog_state_survives_opening_a_book_and_going_back(page, fixture, viewport):
    expected = sorted([fixture['import_book']['title'], fixture['local_book']['title']])
    open_hydrated(page, '/coleccion/todos?ref=quality-ajeno')
    genre = page.get_by_role('group', name='Género')
    view = page.get_by_role('group', name='Vista del catálogo')
    grid = view.get_by_role('button', name='⊞ Cuadrícula')
    as_list = view.get_by_role('button', name='≡ Lista')
    expect(grid).to_have_attribute('aria-pressed', 'true')
    expect(as_list).to_have_attribute('aria-pressed', 'false')
    expect(genre.get_by_role('button', name='Todos', exact=True)).to_have_attribute('aria-pressed', 'true')

    genre.get_by_role('button', name=SEED_GENRE, exact=True).click()
    expect(genre.get_by_role('button', name=SEED_GENRE, exact=True)).to_have_attribute('aria-pressed', 'true')
    expect(genre.get_by_role('button', name='Todos', exact=True)).to_have_attribute('aria-pressed', 'false')
    publisher = page.get_by_label('Filtrar por editorial')
    expect(publisher.locator('option', has_text=SEED_PUBLISHER)).to_have_count(1)
    publisher.select_option(SEED_PUBLISHER)
    page.get_by_label('Filtrar por formato').select_option(SEED_FORMAT)
    page.get_by_label('Ordenar libros').select_option('title')
    as_list.click()
    expect(as_list).to_have_attribute('aria-pressed', 'true')
    expect(grid).to_have_attribute('aria-pressed', 'false')
    expect(page).to_have_url(re.compile(r'vista=list'))
    params = query(page)
    assert params['ref'] == ['quality-ajeno'], 'no se borra la query ajena'
    assert params['editorial'] == [SEED_PUBLISHER]
    assert params['genero'] == [SEED_GENRE]
    assert params['formato'] == [SEED_FORMAT]
    assert params['orden'] == ['title']

    # Cargar todo lo disponible con el scroll progresivo hasta el final del listado.
    pager = page.locator('.col-pager')
    for _ in range(30):
        if pager.locator('.col-pager__end').count():
            break
        pager.scroll_into_view_if_needed()
        page.wait_for_timeout(250)
    end = pager.locator('.col-pager__end')
    expect(end).to_be_visible()
    total = int(re.search(r'(\d+) títulos?', ' '.join(end.inner_text().split()), re.IGNORECASE).group(1))
    titles = visible_titles(page)
    assert len(titles) == total, 'se muestran todos los títulos cargados'
    assert [t for t in titles if t in expected] == expected, 'orden por título de los libros del fixture'

    last = page.locator('.book-row').last
    last.scroll_into_view_if_needed()
    scroll_before = page.evaluate('Math.round(scrollY)')
    page.evaluate('window.__catalogSameDocument = true')
    target = titles[-1]
    last.get_by_role('link', name=target, exact=True).click()
    expect(page).to_have_url(PRODUCT_URL)
    expect(page.get_by_role('heading', level=1)).to_have_text(target)

    page.go_back()
    expect(page).to_have_url(re.compile(r'/coleccion/todos\?'))
    assert page.evaluate('window.__catalogSameDocument === true'), 'Atrás no recarga el documento'
    assert query(page) == params, 'la URL de regreso conserva filtros, orden, vista y query ajena'
    expect(page.get_by_label('Filtrar por editorial')).to_have_value(SEED_PUBLISHER)
    expect(page.get_by_label('Filtrar por formato')).to_have_value(SEED_FORMAT)
    expect(page.get_by_label('Ordenar libros')).to_have_value('title')
    expect(genre.get_by_role('button', name=SEED_GENRE, exact=True)).to_have_attribute('aria-pressed', 'true')
    expect(as_list).to_have_attribute('aria-pressed', 'true')
    expect(grid).to_have_attribute('aria-pressed', 'false')
    expect(page.locator('.book-row .book-row__link')).to_have_count(len(titles))
    assert visible_titles(page) == titles, 'mismos resultados y en el mismo orden'
    expect(page.locator('.col-pager__end')).to_contain_text(f'{total} título')
    page.wait_for_function(f'Math.abs(Math.round(scrollY) - {scroll_before}) <= 80', timeout=5000)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')


def test_invalid_catalog_url_values_fall_back_without_touching_foreign_params(page):
    open_hydrated(page, '/coleccion/todos?ref=quality-ajeno&editorial=No+existe&orden=drop&vista=tabla')
    view = page.get_by_role('group', name='Vista del catálogo')
    expect(view.get_by_role('button', name='⊞ Cuadrícula')).to_have_attribute('aria-pressed', 'true')
    expect(page.get_by_label('Filtrar por editorial')).to_have_value('Todos')
    expect(page.get_by_label('Ordenar libros')).to_have_value('curated')
    expect(page).not_to_have_url(re.compile(r'editorial=|orden=|vista='))
    assert query(page) == {'ref': ['quality-ajeno']}
    expect(page.locator('.col-grid .card')).not_to_have_count(0)
