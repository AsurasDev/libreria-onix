# Diseño oficial de Filosófica

**Fuente oficial:** el artefacto privado «Librería Filosofica» (https://claude.ai/artifact/591pUBQs2dccwKaYrC1Knz), carpeta `project/filosofica/`, **versión `1797258734-e686`**. Es la referencia de todas las páginas de la tienda: inicio (épica #55) y páginas interiores (épica #233). El proyecto de Claude Design del mismo nombre (https://claude.ai/design/p/50dc0fef-ff1d-4609-bb9f-4220fdd22965) es el espacio de trabajo donde se edita; solo cuenta lo publicado en el artefacto. Cambiar la versión oficial exige actualizar este archivo en un PR propio.

El artefacto es un prototipo en React UMD + Babel con datos de ejemplo: sirve como **referencia visual y de comportamiento**, no como arquitectura. La implementación vive en `apps/libreria/frontends/filosofica`.

## Correspondencia con el diseño en cada PR

Todo PR que cambie la apariencia de Filosófica demuestra que corresponde al diseño oficial:

1. Capturas de cada página tocada a 1280×900 y 390×844, de la implementación (QA local) y de la página equivalente del artefacto en la versión fijada.
2. En la descripción del PR, una tabla por página: qué coincide y cada diferencia deliberada con su motivo (datos reales frente a los inventados del prototipo, lógica de pago o de acceso que no se toca, decisiones registradas en la épica).
3. Una diferencia que no esté en esa tabla, en las [diferencias deliberadas](#diferencias-deliberadas-con-el-prototipo) o en la issue es un defecto del PR.

No es una comparación de píxeles: el prototipo usa datos de ejemplo. Las referencias visuales del gate (`test/quality/baselines/filosofica/`) protegen después contra cambios no buscados; su regla de aprobación está en `test/quality/README.md`.

Las fuentes del prototipo no se copian al repositorio: el gate de impacto solo acepta documentación en `docs/`. Las tres texturas que usa la tienda sí están en `apps/libreria/frontends/filosofica/src/styles/filosofica/`.

| Archivo del artefacto | Qué aporta |
|---|---|
| `minimal.jsx`, `minimal.css` | El inicio: barra de categorías, filas, Top 10, Buscar, Autores, Editoriales y Guardados. |
| `vitrina.css` | Tarjetas, filas horizontales y números del Top 10. |
| `vrin.css`, `styles.css` | Sistema visual: variables, facetas (`--facet-shade`), logo. |
| `shared.jsx` | Colecciones, Nav, Footer, buscador y datos de ejemplo (`BOOKS`, `AUTHORS`, `PUBLISHERS`); los valores por defecto del panel están en `TWEAKS_DEFAULTS`. |
| `coleccion.jsx` | Textos de presentación de cada colección. |
| `plate-cover.svg`, `facets.svg`, `plate.svg` | Texturas de portada y fondos. |
| `producto.jsx`, `coleccion.jsx`, `tienda.jsx`, `autor.jsx`, `editorial.jsx`, `busqueda.jsx` | Ficha, colección, catálogo completo, autor, editorial y búsqueda (#233). |
| `bolsa.jsx`, `checkout.jsx`, `checkout.css`, `orden-confirmada.jsx`, `404.jsx` | Bolsa, checkout, pedido confirmado y página 404 (#233). |
| `cuenta.jsx`, `mi-cuenta.jsx`, `WishFlow` en `shared.jsx` | Acceso, Mi cuenta y modal de guardados e interés (#233). |
| `pages.css`, `shop.css` | Estilos de las páginas interiores sobre los que `vrin.css` aplica la capa de Filosófica. |

## Valores tomados del diseño

- Paleta: papel `#E2DCCF`, tinta `#1B1814`, acento ocre `#C2914F`.
- Tipos: DM Serif Display (display), Source Serif 4 (texto), IBM Plex Mono.
- Colecciones y colores: `antigua` `#C2914F`, `moderna` `#8FA3B0`, `contemporanea` `#C8714A`, `etica` `#A3A27A`, `latinoamericana` `#C98F86`, `estetica` `#A8A196`, `ensayo` `#D9644E`, `nuevos` (Novedades) `#93A48A`.
- Filas del inicio: contemporánea, moderna, antigua, ética, latinoamericana y ensayo.
- Qué colección lleva cada producto: [docs/colecciones-catalogo.md](../../colecciones-catalogo.md).
- Opciones por defecto: categorías en fichas y en 2 líneas, números del Top 10 en contorno, tarjeta que crece con ficha y Top 10 visible.

## Diferencias deliberadas con el prototipo

- El Top 10 se ordena por la demanda real de `/store/interest-counts`, con desempate por novedad. El prototipo usa `bookDemand`, que es un número inventado.
- Las fuentes se cargan con `next/font`, no con la hoja de Google Fonts.
- Las opciones del panel de ajustes son constantes en `src/modules/filosofica/home-config.ts`.
- El pie conserva las columnas y los datos actuales de la tienda; los del prototipo («Jumpseller», el correo de ejemplo) no son reales.
