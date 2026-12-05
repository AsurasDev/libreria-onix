# Ajustes visuales y editoriales de Literaria (#2 · A1–A4, F1/F2)

Continuación de [issues-storefront-20261101.md](issues-storefront-20261101.md). B1 y B2 se corrigieron y publicaron en `8345a86`. Este documento resuelve los ajustes pendientes de la issue #2. Solo cambia código de Literaria (`apps/libreria/frontends/literaria`): Filosófica y Segundazo conservan copias idénticas de `HeroLogo.tsx` y `Hero.tsx`, que no se modifican.

Referencia: proyecto Claude Design «Librería», `019e2912-e7b5-7656-8e52-62b855bf1765`. El 25 de noviembre de 2026 se listó el proyecto mediante el MCP. Los etags de `app.jsx` (`1781177853283440`), `shared.jsx` (`1781181564855817`) y `styles.css` (`1781177819636615`) coinciden con la copia canónica de la auditoría, con SHA256 en `.local-quality/design-audit-20261101/reference-canonical/manifest.json`. El original no cambió desde la auditoría.

## Decisiones

| Punto | Decisión | Estado |
| --- | --- | --- |
| A1 · silueta del adorno | Se recupera el original | Código corregido |
| A2 · cursiva del subtítulo | Se recupera el énfasis dentro del copy vigente | Código corregido |
| A3 · cabecera | La composición actual se documenta como versión integrada | Documentado |
| F1 · Guardados | Se conserva con su contador | Documentado |
| F2 · menú móvil | Se conserva | Documentado |
| A4 · contenido comercial | Diferencia de contenido; no se restauran datos ficticios | Documentado |

### A1 — Silueta del adorno

El original usa por defecto la variante `tinta` (`TWEAKS_DEFAULTS.heroLogo` en `shared.jsx`). La tienda también la usa por defecto, pero `HeroLogo.tsx` la dibujaba con el mismo SVG que `liquido`: una mancha redonda con dos gotas en órbita, en lugar de la lágrima colgante del original. No hay registro de que esa variante se aprobara como revisión de diseño, así que se recupera el original.

- `tinta` vuelve a tener su propio SVG: lágrima con sus cuatro fotogramas, filtro goo (`stdDeviation` 5, matriz `24 -12`), gota satélite que sube y baja (`cy` 22→8→40→22), filamento elástico y los dos brillos (elipse girada −22° y punto de brillo).
- `liquido` recupera los detalles que faltaban: radios animados de las dos gotas en órbita y la tercera gota pequeña.
- El CSS de `.hero__ornament` y `.hero-logo*` ya coincidía con `styles.css` del original y no se toca. La caja, la posición y la paleta se mantienen.

### A2 — Énfasis en cursiva del subtítulo

El copy vigente conserva la frase. El texto por defecto (`DEFAULT_TEXTS`) y el sembrado en Medusa (`store-ui-texts-seed.ts`) empiezan por «Una librería sobre lo que se escribe, lo que se piensa…». La pérdida de la cursiva no fue una decisión editorial: el párrafo se pintaba como texto plano porque el copy llega como cadena desde `store.metadata.ui_texts`.

`HeroSubtitle` (en `Hero.tsx`) envuelve en `<em>` la primera aparición de «lo que se escribe». La regla CSS `.hero__sub p em` ya existía, incluida la variante tipográfica `data-italic="mono"`. Si una persona administradora cambia el copy en Medusa y la frase desaparece, el párrafo se muestra sin énfasis. Esa ausencia sería un cambio editorial de quien edita el copy, no una regresión del código. No se interpreta marcado HTML ni Markdown desde los metadatos.

### A3, F1 y F2 — Cabecera integrada

Guardados (F1) y el menú móvil (F2) son funciones autorizadas y se conservan. La composición actual pasa a ser la **versión integrada de referencia**. Su diferencia con el prototipo es una extensión aceptada, no una regresión.

| Zona | Original | Versión integrada |
| --- | --- | --- |
| Escritorio · grupo central | Autores, Editoriales | Autores, Editoriales, ♡ Guardados con contador, ⌕ Buscar |
| Escritorio · acciones | ⌕ Buscar, Cuenta, Bolsa con contador | Cuenta, Bolsa con contador |
| ≤ 900 px · barra | Marca y los mismos enlaces | Marca; acciones ⌕ Buscar, Cuenta, Bolsa y botón Menú/Cerrar |
| ≤ 900 px · panel | No existe | Catálogo, Autores, Editoriales y Guardados, bajo la barra; se cierra con Escape o al cambiar de ruta |

Zonas que deben **seguir fieles al original** y que una comparación futura debe tratar como comparables:

- La marca «Literaria.»: tipografía, métricas (B2) y color del punto.
- La tipografía de la cabecera: familia mono, mayúsculas, espaciado y colores de enlace y hover. Los enlaces nuevos reutilizan las mismas clases.
- Cuenta y Bolsa: estilo del contador y orden relativo.
- Todo el contenido debajo de la cabecera: hero (adorno, título, subtítulo, meta), marquesina, destacado, manifiesto y pie, salvo el contenido dinámico de A4.

Zonas que son **extensión autorizada** y se excluyen de la paridad con el prototipo: la posición de Guardados y de su contador, el traslado de Buscar al grupo central en escritorio, el botón Menú, el panel desplegable y la recolocación de Buscar en móvil. La auditoría no certificó todos los estados del menú. Sus interacciones quedan cubiertas por las regresiones E2E de #15, no por esta comparación.

### A4 — Contenido comercial y catálogo dinámico

Son diferencias de contenido, no defectos visuales:

- Ubicación: el original muestra «Bogotá · Calle 70a #4-12» y la tienda «Librería online · Bogotá, Colombia» por defecto, o el valor de `ui_texts`.
- Atención: el original dice «Recogida en tienda — gratis» y la tienda «Oficinas: atención con cita previa».
- Segunda frase del subtítulo, cifra de títulos (calculada del catálogo real), libros, precios y portadas.

No se restauran la dirección, las cifras ni los precios ficticios del prototipo. El copy vigente se valida como contenido editable en Medusa. La regresión visual usa el catálogo y los textos sembrados por la suite de calidad (`store-ui-texts-seed.ts` y fixtures de QA), que son estados equivalentes y reproducibles. No usa datos de producción.

## Pruebas

- Nuevas unitarias en `tests/unit/hero-logo.test.mjs`: silueta, filtro, satélite, filamento y brillos de `tinta`; tres gotas y radios animados de `liquido`; cursiva presente cuando el copy contiene la frase y ausente cuando no.
- Las unitarias existentes del hero y del logo se mantienen sin cambios.

## Pendiente para cerrar #2

1. Regenerar con `make qa-baselines` las referencias afectadas por el adorno y la cursiva: `test/quality/baselines/home-1280x900.png` y `home-390x844.png`. Inspeccionarlas y guardarlas en un commit; después ejecutar `make qa-visual` y `make qa-pr-check`.
2. Repetir la comparación Playwright contra el original con los mismos tamaños, fuentes y estados. Separar las zonas comparables de las extensiones autorizadas descritas arriba y conservar mapas, capturas y diferencias residuales.

Hasta completar ambos pasos, la issue sigue abierta: este cambio la referencia, pero no la cierra.
