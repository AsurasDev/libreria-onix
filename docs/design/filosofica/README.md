# Diseño oficial de Filosófica

Hay dos fuentes oficiales, cada una con su versión fijada. Las dos son artefactos privados de la persona propietaria.

| Alcance | Artefacto | Carpeta | Versión |
|---|---|---|---|
| Inicio y sus vistas (Buscar, Autores, Editoriales, Guardados y las ocho colecciones), barra superior, pie y sistema visual de toda la tienda | [«Filosófica — Inicio»](https://claude.ai/artifact/DpVzNtEWSUNBCnR3KwBt7t) | `project/` | **`1797691794-6edf`** |
| Páginas interiores (épica #233): contenido, estructura y comportamiento | [«Librería Filosofica»](https://claude.ai/artifact/591pUBQs2dccwKaYrC1Knz) | `project/filosofica/` | **`1797258734-e686`** |

Si se contradicen, manda «Filosófica — Inicio». Las páginas interiores toman la estructura del segundo artefacto y el acabado del primero: bloques de color plano, portadas de papel con filete y pie oscuro. Ya no se usa el sombreado facetado (`--facet-shade`) de `vrin.css`.

Cambiar una versión oficial exige actualizar este archivo en un PR propio.

Los artefactos son prototipos con datos de ejemplo: sirven como **referencia visual y de comportamiento**, no como arquitectura. La implementación vive en `apps/libreria/frontends/filosofica`.

## Correspondencia con el diseño en cada PR

Todo PR que cambie la apariencia de Filosófica demuestra que corresponde al diseño oficial:

1. Capturas de cada página tocada a 1280×900 y 390×844, de la implementación (QA local) y de la página equivalente del artefacto en la versión fijada.
2. En la descripción del PR, una tabla por página: qué coincide y cada diferencia deliberada con su motivo (datos reales frente a los inventados del prototipo, lógica de pago o de acceso que no se toca, decisiones registradas en la épica).
3. Una diferencia que no esté en esa tabla, en las [diferencias deliberadas](#diferencias-deliberadas-con-el-prototipo) o en la issue es un defecto del PR.

No es una comparación de píxeles: el prototipo usa datos de ejemplo. Las referencias visuales del gate (`test/quality/baselines/filosofica/`) protegen después contra cambios no buscados; su regla de aprobación está en `test/quality/README.md`.

El artefacto del inicio está dibujado a 1440 px de ancho y no incluye versión móvil. A 390×844 se comprueba que se conservan el orden, los colores y los tipos, y que nada se corta.

Las fuentes del prototipo no se copian al repositorio: el gate de impacto solo acepta documentación en `docs/`. Las tres texturas que usa la tienda sí están en `apps/libreria/frontends/filosofica/src/styles/filosofica/`.

Archivos de «Filosófica — Inicio»:

| Archivo | Qué aporta |
|---|---|
| `Main.dc.html` | Inicio: barra superior, categorías, Top 10, seis filas y pie. |
| `Buscar.dc.html`, `Autores.dc.html`, `Editoriales.dc.html`, `Guardados.dc.html` | Las vistas que abre cada categoría. |
| `Coleccion-*.dc.html` | La cuadrícula de cada una de las ocho colecciones. |

Archivos de «Librería Filosofica» (`minimal.*` y `vitrina.css` describen el inicio anterior y ya no son referencia):

| Archivo | Qué aporta |
|---|---|
| `vrin.css`, `styles.css` | Estilos base de las páginas interiores, sin el sombreado facetado. |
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
- Portada sin imagen: papel con filete de 1 px, editorial arriba, título y autor en un bloque recto del color del libro y número abajo. El color sale de los ocho de las colecciones.
- Cuadrículas: 6 columnas a 1440 px, con 32 px entre filas y 16 px entre columnas.
- Pie: fondo `#1B1814`, texto `#E8DFCF`.
- Filas del inicio: contemporánea, moderna, antigua, ética, latinoamericana y ensayo.
- Qué colección lleva cada producto: [docs/colecciones-catalogo.md](../../colecciones-catalogo.md).
- Opciones por defecto: categorías en fichas y en 2 líneas, números del Top 10 en contorno, tarjeta que crece con ficha y Top 10 visible.

## Diferencias deliberadas con el prototipo

- El Top 10 se ordena por la demanda real de `/store/interest-counts`, con desempate por novedad. El orden del prototipo es de ejemplo.
- Las fuentes se cargan con `next/font`, no con la hoja de Google Fonts.
- Las opciones del panel de ajustes son constantes en `src/modules/filosofica/home-config.ts`.
- El número de la portada (`№`) es la posición del libro en su fila o cuadrícula. El prototipo muestra un número de catálogo que la tienda no tiene.
- Los libros con imagen de portada la muestran completa; el prototipo solo dibuja portadas sin imagen.
- En el Top 10, el desplazamiento se ancla al número con su tarjeta como una sola pieza. El prototipo declara dos anclas y la fila puede saltar unos píxeles al cargar.
- El margen lateral es el 5 % del ancho, con un máximo de 80 px, como en las páginas interiores. A 1440 px mide 72 px y en el prototipo 80 px.
- El pie conserva las columnas y los datos actuales de la tienda; los del prototipo («Jumpseller», el correo de ejemplo) no son reales.
