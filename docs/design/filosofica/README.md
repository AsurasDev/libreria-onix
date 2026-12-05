# Diseño aprobado del inicio de Filosófica

El prototipo aprobado vive en el artefacto privado «Librería Filosofica» (https://claude.ai/artifact/591pUBQs2dccwKaYrC1Knz), carpeta `project/filosofica/`. Es un prototipo en React UMD + Babel con datos de ejemplo: sirve como **referencia visual y de comportamiento**, no como arquitectura. La implementación vive en `apps/libreria/frontends/filosofica` (épica #55).

Las fuentes del prototipo no se copian al repositorio: el gate de impacto solo acepta documentación en `docs/`. Las tres texturas que usa la tienda sí están en `apps/libreria/frontends/filosofica/src/styles/filosofica/`.

| Archivo del artefacto | Qué aporta |
|---|---|
| `minimal.jsx`, `minimal.css` | El inicio: barra de categorías, filas, Top 10, Buscar, Autores, Editoriales y Guardados. |
| `vitrina.css` | Tarjetas, filas horizontales y números del Top 10. |
| `vrin.css`, `styles.css` | Sistema visual: variables, facetas (`--facet-shade`), logo. |
| `shared.jsx` | Colecciones, Nav, Footer, buscador y datos de ejemplo (`BOOKS`, `AUTHORS`, `PUBLISHERS`); los valores por defecto del panel están en `TWEAKS_DEFAULTS`. |
| `coleccion.jsx` | Textos de presentación de cada colección. |
| `plate-cover.svg`, `facets.svg`, `plate.svg` | Texturas de portada y fondos. |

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
