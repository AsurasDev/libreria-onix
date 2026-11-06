# Research: Verificación pixel-perfect vs diseño en vivo + trigger del buscador del pie

**Fase 0** · Branch `003-verify-live-design-footer-search` · 2026-06-18

Sin NEEDS CLARIFICATION en el spec. Esta fase consolida la fuente de las reglas y las decisiones.

## R1 — Fuente canónica: proyecto en vivo, no el bundle estático

**Decision**: usar el proyecto **en vivo** de Claude Design "Librería"
(`projectId 019e2912-e7b5-7656-8e52-62b855bf1765`), accedido por el conector MCP `claude_design`
(DesignSync: `get_project`/`list_files`/`get_file`), como fuente de verdad para esta verificación.

**Rationale**: el enlace de handoff estático que usó la feature 002 expiró ("not found"); el proyecto
en vivo es la fuente vigente y permite verificación reproducible fichero a fichero.

**Alternatives considered**: re-descargar el bundle de handoff — descartado: el share link ya no
resuelve.

## R2 — Verificación de paridad (cómo se detectó la brecha única)

**Decision**: extraer los selectores de clase del `shop.css` y `styles.css` en vivo y comprobar su
cobertura contra `literaria-shop.css` + `literaria.css` del repo; comparar `shared.jsx` (paletas,
tweaks, nav, datos) y el copy de `app.jsx`.

**Resultado**: `shop.css` 222/222 clases cubiertas; `shared.jsx`/`styles.css`/copy coincidentes. Única
diferencia: el repo referenciaba `.footer-find__form--trigger` en `FooterSearch.tsx` pero no definía
sus reglas — omisión del port de 002.

**Alternatives considered**: diff byte a byte de cada archivo — inviable por la traducción JSX→Next; la
cobertura de selectores CSS es el proxy de mayor señal para paridad visual.

## R3 — Reglas a portar (literales del `styles.css` en vivo)

**Decision**: portar exactamente este bloque, junto a `.footer-find__form`:

```css
button.footer-find__form,
.footer-find__form--trigger {
  width: 100%;
  background: transparent;
  color: var(--fg);
  border-left: 0;
  border-right: 0;
  text-align: left;
  font: inherit;
  cursor: pointer;
}
.footer-find__form--trigger .footer-find__inputwrap {
  min-height: calc(clamp(48px, 9.4vw, 168px) * var(--find-scale, 1) * 0.92);
}
.footer-find__form--trigger .footer-find__ghost {
  position: static;
  inset: auto;
  width: 100%;
}
.footer-find__form--trigger:hover .footer-find__go {
  transform: translate(-3px, -3px);
  background: var(--accent);
  color: var(--bg);
}
.footer-find__form--trigger:hover .footer-find__go .dot { color: var(--bg); }
```

**Rationale**: pixel-perfect exige los valores exactos; el `min-height` depende de `--find-scale` para
respetar el deslizador "Buscador" del panel de tweaks.

**Alternatives considered**: reescribir el trigger como otro componente/estilo — descartado por YAGNI:
la clase ya existe y solo faltaban sus reglas.

## R4 — Estado

**Decision**: la corrección ya está aplicada en el commit `437da58` (rama `002-pixel-perfect-design-sync`,
PR #2) y `npm run build` pasa. Esta feature documenta formalmente la verificación y el cierre.
