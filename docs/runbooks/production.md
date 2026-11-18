# Runbook de producción (Railway)

Los agentes nunca despliegan, revierten ni cambian la configuración de producción. Estos pasos son para las personas responsables (@AsurasDev).

Proyecto Railway `6b86d28f-e338-4b4a-bb62-ee8489f183a8`, entorno `production`. El mapa de servicios, carpetas y Dockerfiles está en [docs/railway-componentes.json](../railway-componentes.json).

## Servicios y comprobación posterior al despliegue

| Servicio Railway | Carpeta | `/health` | `/version` |
|---|---|---|---|
| `backend` | `apps/libreria/backend` | nativo de Medusa (`OK`) | `src/api/version/route.ts` |
| `storefront` (Literaria) | `apps/libreria/frontends/literaria` | `src/app/health/route.ts` | `src/app/version/route.ts` |
| `filosofica` | `apps/libreria/frontends/filosofica` | igual que Literaria | igual que Literaria |
| `segundazo-libros` | `apps/libreria/frontends/segundazo` | igual que Literaria | igual que Literaria |
| `ERPNext`, `Akeneo`, `n8n`, `Publisher-Enrichment`, `onix-sync` | ver mapa | no aplica | no aplica |

`/version` devuelve solo `RAILWAY_GIT_COMMIT_SHA` y `RAILWAY_ENVIRONMENT_NAME`.

### Healthchecks de Railway

Railway llama al healthcheck solo durante el despliegue: si la versión nueva no responde 200 a tiempo, el despliegue falla y sigue atendiendo la anterior. No vigila el servicio después; eso lo hacen el smoke y la monitorización.

| Servicio | `healthcheckPath` | Origen |
|---|---|---|
| Tiendas (`storefront`, `filosofica`, `segundazo-libros`) | `/`, timeout 300 s | `apps/libreria/railway.json` |
| `backend` | configurado en el panel de Railway | no versionado |
| `onix-sync` | `/health` | `apps/catalogo-libros/railway.json` |
| `n8n` | `/healthz`, timeout 120 s | `apps/integraciones/n8n/railway.json` |
| `ERPNext` | `/api/method/ping`, timeout 600 s | `apps/inventario/railway.json` |

**Decisión (2026-11-06):** las tiendas mantienen `/` y no pasan a `/health`. Renderizar la portada comprueba que la tienda arranca, conecta con el backend y tiene bien su configuración (por ejemplo, la clave publicable de Medusa); `/health` solo comprobaría que el proceso de Next.js está vivo. A cambio, con el backend caído no se pueden desplegar las tiendas: primero se recupera el backend. `/health` y `/version` quedan para el smoke posterior al despliegue.

## Flujo de publicación

1. El PR pasa `quality-gate` y `verify-pr`; una persona lo revisa, añade `ready-to-merge` y `verify-full` (`.github/workflows/verify-full.yml`) pasa en ese commit. Estos tres checks y la revisión de CODEOWNERS deben ser obligatorios en la protección de `main`; sin esa regla, GitHub no impide una fusión directa. Antes de crear el PR, `make qa-pr-check` y `make pr` (ver `AGENTS.md`).
2. La persona fusiona. Railway despliega `main`; con **Wait for CI** activado espera a GitHub Actions del commit fusionado y no despliega si fallan.
3. El healthcheck de Railway debe pasar antes de cambiar el tráfico; si falla, sigue activo el despliegue anterior.
4. Tras el despliegue, Railway envía `deployment_status` y `.github/workflows/smoke.yml` ejecuta `make verify-smoke` contra la URL del entorno: `/health`, `/version` y el commit esperado. Solo hace GET. Corre automáticamente únicamente para los entornos listados en la variable de repositorio `SMOKE_ENVIRONMENTS` (nombres exactos separados por comas: backend y las tres tiendas); a mano, con `workflow_dispatch`, siempre. A 2026-11-04 GitHub no tiene deployments registrados (Railway despliega sin crearlos), así que el evento no llega: deja la variable sin definir y lanza el smoke a mano hasta que Railway publique deployments en GitHub.
5. La persona observa errores, latencia y el monitor sintético (`store_synthetic_success`) durante la ventana acordada y luego ejecuta `project-status` con `smoke_passed` y `observed`.

Comprobación manual de una tienda:

```bash
make verify-smoke BASE_URL=https://<dominio-de-la-tienda> EXPECTED_COMMIT=<sha>
```

## Entornos de PR

Si se activan entornos de PR en Railway, cada uno usa **sus propios datos**: bases nuevas con datos ficticios, nunca copia de producción ni credenciales productivas. Sin stock ficticio ni compras reales en producción.

## Migraciones: expand and contract

Medusa (`wishlist`, `search-insights`, `currency-equivalence`), el esquema ONIX de `apps/catalogo-libros/schema/migrations` y ERPNext siguen estos pasos:

1. **Expand**: tablas, columnas o índices nuevos compatibles hacia atrás (nullable o con default). El código antiguo y el nuevo funcionan.
2. **Migrate**: código que escribe ambas formas o rellena en lotes pequeños.
3. **Switch**: leer la forma nueva, detrás de un flag si afecta a clientes.
4. **Contract**: en una publicación posterior, tras observar, eliminar la forma antigua.

Nunca combines un paso destructivo con el cambio de código que lo necesita. Revertir un despliegue revierte código, **no datos**.

## Incidentes

1. **Mitigar**: desactivar el flag o volver al despliegue anterior en Railway (Deployments → despliegue anterior → Rollback). Los datos no se revierten.
2. **Confirmar**: `make verify-smoke BASE_URL=<url> EXPECTED_COMMIT=<sha revertido>`.
3. **Registrar**: abrir o actualizar la issue de incidente (`smoke.yml` la abre si falla en un entorno con `production` en el nombre).
4. **Causa**: corregir por el flujo normal (`plan-work` → `implement` → `verify` → `deliver`).
5. **Prevenir**: añadir una prueba que falle sin la corrección.
