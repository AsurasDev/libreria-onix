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

1. Cada SHA del PR ejecuta automáticamente `quality-gate`, `unit-coverage-90`, `verify-pr` y `verify-full`. Los cuatro checks y la rama actualizada son obligatorios en el ruleset de `main`; no se exige aprobación humana ni etiqueta. Antes de crear el PR, `make qa-pr-check` y `make pr` (ver `AGENTS.md`).
2. La persona fusiona. Railway despliega `main`; con **Wait for CI** activado espera a GitHub Actions del commit fusionado y no despliega si fallan.
3. El healthcheck de Railway debe pasar antes de cambiar el tráfico; si falla, sigue activo el despliegue anterior.
4. Tras el despliegue, Railway envía `deployment_status` y `.github/workflows/smoke.yml` ejecuta `make verify-smoke` contra la URL del entorno: `/health`, `/version` y el commit esperado. Solo hace GET. Corre automáticamente únicamente para los entornos listados en la variable de repositorio `SMOKE_ENVIRONMENTS` (nombres exactos separados por comas: backend y las tres tiendas); a mano, con `workflow_dispatch`, siempre. A 2026-11-04 GitHub no tiene deployments registrados (Railway despliega sin crearlos), así que el evento no llega: deja la variable sin definir y lanza el smoke a mano hasta que Railway publique deployments en GitHub.
5. La persona observa errores, latencia y el monitor sintético (`store_synthetic_success`) durante la ventana acordada y luego ejecuta `project-status` con `smoke_passed` y `observed`.

Comprobación manual de una tienda:

```bash
make verify-smoke BASE_URL=https://<dominio-de-la-tienda> EXPECTED_COMMIT=<sha>
```

## Backend por tienda

Decisión en [ADR 0001](../adr/0001-un-backend-por-tienda.md). Mientras el backend actual no tenga `BOOKSTORE_ID`, funciona en modo compartido: las tres tiendas y `FILOSOFICA_/SEGUNDAZO_*` siguen como hoy.

| Variable | Dónde | Uso |
|---|---|---|
| `BOOKSTORE_ID` | backend dedicado | `literaria`, `filosofica` o `segundazo-libros`. Activa el modo tienda única. Otro valor no impide arrancar, pero hace fallar cada ruta, job o script que consulta la tienda. |
| `STOREFRONT_URL` | backend dedicado | Origen HTTPS de su tienda: retorno de MercadoPago, `bookstore-auth` y enlaces de correo. |
| `OTEL_SERVICE_NAME` | backend dedicado | Etiqueta `service` de la telemetría, por ejemplo `medusa-filosofica`. |
| `MEDUSA_BASE_URL_<LITERARIA\|FILOSOFICA\|SEGUNDAZO>` | ERPNext (worker de comercio) | Backend de cada tienda. Si falta, se usa `MEDUSA_BASE_URL`. |
| `MEDUSA_ADMIN_EMAIL_<TIENDA>`, `MEDUSA_ADMIN_PASSWORD_<TIENDA>` | ERPNext | Cuenta de administración de ese backend. Solo se leen junto a su `MEDUSA_BASE_URL_<TIENDA>`. |
| `MEDUSA_BASE_URL` | n8n | El flujo 03 (Segundazo) llama a `/admin/erpnext/snapshot` de esta URL. En el corte se apunta al backend de Segundazo; no hay cambio de código. |

**Bootstrap de una base nueva** (lo hace una persona; nunca contra la base del backend compartido):

1. Crear el Postgres y el Redis propios y el servicio desde `AsurasDev/libreria-onix@develop`, raíz `apps/libreria/backend`, con `BOOKSTORE_ID`, `STOREFRONT_URL`, `OTEL_SERVICE_NAME`, su `GOOGLE_CALLBACK_URL` y sus `MERCADOPAGO_*_URL`.
2. `npx medusa db:migrate`. También ejecuta `src/migration-scripts`:
   - `initial-data-seed` y `colombia-only-commerce` dejan el Store, la región y `warehouse-co`;
   - con `BOOKSTORE_ID`, `filosofica-store` y `segundazo-store` no crean canales;
   - `store-ui-texts-seed` solo siembra textos en el backend de Literaria.

   Revisa el log. Si un script falló, por ejemplo porque aún no existía `warehouse-co`, vuelve a ejecutarlo con `npx medusa exec ./src/migration-scripts/<script>.ts`.
3. Comprobar que la clave publicable está ligada al canal por defecto del Store, en Administración > Ajustes > Claves API, y llevar su token a la tienda (`NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`, variable de build).
4. Smoke: `make verify-smoke BASE_URL=<backend>` y `GET /store/ui-texts` con la clave publicable.

Los pasos de migración de datos, corte y contract están en el ADR.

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
