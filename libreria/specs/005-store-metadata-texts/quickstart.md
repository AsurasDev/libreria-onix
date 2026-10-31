# Quickstart: Validación de Store Metadata Texts

**Feature**: 005-store-metadata-texts | **Date**: 2026-06-20

---

## Prerequisitos

- Backend Medusa corriendo en `http://localhost:9000`
- Storefront corriendo en `http://localhost:8000` (o dev server activo)
- Variables de entorno configuradas: `NEXT_PUBLIC_MEDUSA_BACKEND_URL`, `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`

---

## Escenario 1: Verificar que el endpoint expone metadata

```bash
PUB_KEY=$(grep NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY frontends/literaria/.env.local | cut -d= -f2 | tr -d '"')
curl -s "http://localhost:9000/store?fields=+metadata" \
  -H "x-publishable-api-key: $PUB_KEY" | python3 -c \
  "import sys,json; d=json.load(sys.stdin); print(d.get('store',{}).get('metadata'))"
```

**Esperado**: `None` o `{}` si la metadata está vacía, o el objeto con `ui_texts` si ya fue configurada.

---

## Escenario 2: Configurar un texto desde el admin y verificarlo en el storefront

### Setup

1. Abrir el admin panel de Medusa (e.g. `http://localhost:7001` o la URL de producción)
2. Ir a **Settings → Store**
3. En el campo **Metadata**, añadir o editar:

```json
{
  "ui_texts": {
    "hero_season": "Vol. TEST — Verificación 2026"
  }
}
```

4. Guardar los cambios

### Verificar en API

```bash
PUB_KEY=$(grep NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY frontends/literaria/.env.local | cut -d= -f2 | tr -d '"')
curl -s "http://localhost:9000/store?fields=+metadata" \
  -H "x-publishable-api-key: $PUB_KEY" | python3 -c \
  "import sys,json; d=json.load(sys.stdin); ui=d.get('store',{}).get('metadata',{}).get('ui_texts',{}); print('hero_season:', ui.get('hero_season','[not set]'))"
```

**Esperado**: `hero_season: Vol. TEST — Verificación 2026`

### Verificar en storefront (dev server)

```bash
# Reiniciar el dev server para que el fetch de build-time se re-ejecute
kill $(lsof -ti:8000) && cd frontends/literaria && npx next dev -p 8000 &
sleep 15
curl -s http://localhost:8000/dk/ | grep -o "Vol. TEST[^<]*"
```

**Esperado**: `Vol. TEST — Verificación 2026` en el HTML de la home page.

---

## Escenario 3: Fallback cuando backend no disponible

### Setup

1. Detener el backend Medusa
2. Reiniciar el dev server del storefront

### Verificación

```bash
# Dev server debería arrancar con warning en logs
curl -s http://localhost:8000/dk/ | grep -o "Vol\. [0-9]*[^<]*"
```

**Esperado**:
- Dev server inicia **sin errores**
- La home page muestra el valor de `DEFAULT_TEXTS.hero_season` ("Vol. 07 — Otoño 2026")
- Los logs del dev server muestran un `warn` indicando que usó el fallback

---

## Escenario 4: Build completo con textos configurados

```bash
# Con backend corriendo y ui_texts configurado en metadata
cd frontends/literaria
npx next build
```

**Esperado**:
- Build completa sin errores TypeScript
- En el output del build aparece la página home como estática (`○` o `●`)
- El HTML generado en `.next/server/app/dk/page.html` contiene el texto configurado

---

## Señales de éxito

| Verificación | Señal |
|---|---|
| API expone metadata | `GET /store?fields=+metadata` retorna objeto con `ui_texts` |
| Texto dinámico en home | Hero muestra el valor editado desde el admin tras reinicio del server |
| Fallback funciona | Dev server arranca con backend detenido, muestra DEFAULT_TEXTS |
| TypeScript limpio | `tsc --noEmit` en `frontends/literaria` — cero errores |
| Build pasa | `npx next build` en `frontends/literaria` — sin errores |
| Sin peticiones en runtime | DevTools Network tab al cargar `/dk/` — sin llamadas a `localhost:9000/store` |

---

## Campos configurables (referencia para el administrador)

| Clave en metadata | Sección del sitio | Valor por defecto |
|---|---|---|
| `ui_texts.hero_location` | Hero — línea 1 | "Bogotá · Calle 70a #4-12" |
| `ui_texts.hero_tagline` | Hero — línea 2 | "Librería independiente · Desde 2018" |
| `ui_texts.hero_season` | Hero — línea 3 | "Vol. 07 — Otoño 2026" |
| `ui_texts.hero_subtitle` | Hero — párrafo de misión | *(texto completo de la misión)* |
| `ui_texts.hero_shipping` | Hero — info de envíos | "Envíos a toda Colombia" |
| `ui_texts.hero_pickup` | Hero — info de recogida | "Recogida en tienda — gratis" |
| `ui_texts.manifesto_text` | Sección Manifiesto | *(texto completo del manifiesto)* |
| `ui_texts.newsletter_heading` | Sección Newsletter — título | "Boletín Literaria: una lectura semanal a tu correo." |
| `ui_texts.newsletter_note` | Newsletter — nota fina | "Una vez por semana · sin spam · Cancelas cuando quieras." |
