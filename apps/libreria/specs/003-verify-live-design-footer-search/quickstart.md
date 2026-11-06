# Quickstart: Validación del trigger del buscador del pie

**Branch** `003-verify-live-design-footer-search` · Guía de validación visual

## Prerrequisitos

```bash
# Gate de build
npm run build                       # raíz del monorepo, cero errores

# Dev server (sin turbopack — ver nota de 002)
npx next dev -p 8010                 # desde frontends/literaria, http://localhost:8010
```

Referencia de diseño: el render del proyecto **en vivo** "Librería" en claude.ai/design
(`projectId 019e2912-e7b5-7656-8e52-62b855bf1765`), accesible vía el conector MCP `claude_design`.

## Escenarios de validación

### 1. Buscador universal del pie — reposo (US1 · FR-001/003)

1. Abrir la home y desplazarse al pie.
2. ✅ El bloque del buscador universal ocupa todo el ancho, fondo transparente, contenido alineado a la
   izquierda.
3. ✅ El alto del área de entrada escala al mover el deslizador "Buscador" del panel de tweaks
   (`find-scale`).
4. Comparar contra el render del proyecto en vivo.

### 2. Buscador universal del pie — hover (US1 · FR-002)

1. Pasar el cursor sobre el bloque del buscador del pie.
2. ✅ El botón "Buscar." se eleva (translate -3px,-3px) y adopta el color de acento; su punto (`.dot`)
   pasa al color de fondo.

### 3. Comportamiento (US1 · FR-004)

1. Hacer clic en el bloque del buscador del pie.
2. ✅ Se abre el overlay de búsqueda (sin cambios respecto al comportamiento previo).

### 4. Sin regresiones (FR-005)

1. Recorrer brevemente home, catálogo, producto, autor, editorial, búsqueda, bolsa y cuenta.
2. ✅ Ninguna otra vista cambió respecto a la implementación de la feature 002.

## Criterio de cierre

Escenarios 1–4 en ✅, `npm run build` sin errores, y el bloque del buscador del pie sin diferencias
perceptibles contra el proyecto en vivo (SC-001/SC-002/SC-003/SC-004).

## Estado

Corrección aplicada en commit `437da58` (PR #2); build verificado en verde.
