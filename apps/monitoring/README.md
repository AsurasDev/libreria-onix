# Monitoreo SRE de la tienda

Stack abierto autoalojado en el proyecto Railway **monitoreo-tienda** (`ab76e0cb-2e66-40a8-9468-92c88337d275`, entorno `production`).

- Panel: https://grafana-production-e627.up.railway.app/d/literaria-store
- Proyecto: https://railway.com/project/ab76e0cb-2e66-40a8-9468-92c88337d275
- Usuario inicial de Grafana: `admin`. La contraseña está en la variable `GF_SECURITY_ADMIN_PASSWORD` del servicio `grafana`; no se guarda en Git. Cambiarla en Grafana después del primer acceso y conservarla en el gestor de contraseñas. Esa variable solo inicializa una base de datos nueva: editarla no cambia la contraseña de una cuenta ya existente.
- Alertas visibles en Grafana/Alertmanager; por decisión del usuario no hay destinatarios externos.

## Servicios y conexiones

| Servicio | Puerto | Persistencia | Exposición |
|---|---:|---|---|
| Grafana OSS | 3000 | `/var/lib/grafana` | HTTPS, autenticación obligatoria |
| Collector OpenTelemetry | 4318 / 9464 | Sin volumen | Solo OTLP 4318 por HTTPS, bearer token obligatorio |
| Prometheus | 9090 | `/prometheus` | Red privada |
| Alertmanager | 9093 | `/alertmanager` | Red privada |
| Blackbox Exporter | 9115 | Sin volumen | Red privada |
| Navegador Playwright | 9100 | `/data` | Red privada |

Cada proyecto tiene red privada independiente. Next.js y Medusa envían métricas OTLP HTTP/JSON al colector central por HTTPS. Prometheus consulta internamente el colector, las comprobaciones HTTP y el navegador. No se publican bases de datos, Prometheus ni puertos de administración del colector.

Prometheus conserva hasta **15 días o 2 GB**, lo que se alcance primero. Esto limita sus datos, no el tamaño total facturado del volumen. Grafana, Prometheus, Alertmanager y el navegador tienen volúmenes separados. Prometheus/Grafana/Alertmanager ajustan los permisos iniciales y ejecutan el proceso como usuario sin privilegios. Los respaldos de esos volúmenes requieren una política independiente; no confundir persistencia con respaldo.

## Qué medimos

El agente usa OpenTelemetry Metrics SDK y exportación acumulativa cada 15 segundos. Se precarga con `NODE_OPTIONS` antes de iniciar el servidor Node; observa respuestas HTTP terminadas e interrupciones de conexión. La duración del servidor cubre hasta finalizar la respuesta, incluyendo streaming, y excluye la red entre Railway y el comprador.

- `store_http_requests_total`: contador por servicio, familia de ruta, método, estado y tráfico.
- `store_http_duration_seconds_bucket`: histograma para p50/p95/p99.
- `store_http_active`, `store_http_aborted_total`: concurrencia y conexiones interrumpidas. Los abortos se muestran aparte del error rate 5xx.
- `store_dependency_duration_seconds_bucket`: tiempo de `fetch`/Undici hasta recibir cabeceras. No mide el cuerpo completo ni clientes HTTP ajenos a Undici.
- `store_process_uptime_seconds`, `store_process_memory_bytes`: proceso y presencia de telemetría.
- `store_browser_vital_bucket`: LCP/INP/TTFB en milisegundos, CLS sin unidad, calculados con `web-vitals`.
- `store_browser_errors_total`: errores de JavaScript y promesas rechazadas, sin mensajes ni trazas con datos del usuario.

La tasa de errores usa **5xx / todas las respuestas terminadas**. Los 4xx se muestran por separado. El panel excluye comprobaciones etiquetadas con `X-Literaria-Synthetic: 1` o `LiterariaMonitor`. Esa identificación ayuda a separar tráfico, no es una autenticación. Las solicitudes del backend iniciadas por renderizados sintéticos podrían no conservar la marca si la aplicación no propaga ese encabezado.

Los labels son conjuntos acotados. No enviamos URL completa, query strings, ISBN, ID de producto, carrito, cliente, IP, cookie ni cuerpos de las operaciones comerciales. El endpoint del navegador solo acepta nombres predefinidos y números, valida el origen exacto, limita el tamaño y aplica un límite global por proceso. Los errores del navegador son agregados, no tienen stack traces. No equivale a un sistema de seguimiento individual de errores.

Las métricas de navegador necesitan visitas reales; INP necesita interacción. El navegador sintético no envía RUM. Sin muestras se muestra ausencia de datos, no un valor cero. Los histogramas aproximan percentiles; con poco tráfico se interpretan con cautela.

## Comprobaciones automáticas

Blackbox consulta inicio, catálogo y `/health` de Medusa cada minuto, incluyendo TLS. Playwright ejecuta cada treinta minutos, después de terminar el recorrido anterior: inicio, búsqueda por ISBN, ficha, portada, precio, añadir a bolsa, subir/bajar cantidad y retirar el libro. No inicia sesión, no llega a checkout ni ejecuta pagos.

El navegador usa exclusivamente un contexto persistido de monitoreo y reutiliza su carrito. Limpia una ejecución anterior y vuelve a intentar la limpieza al terminar; un fallo persistente puede dejar un carrito vacío o una línea de prueba hasta la próxima recuperación. La cookie permanece en `/data/browser-state.json`, con permisos restringidos. El último fallo conserva `/data/last-failure.png`, accesible solo mediante el servicio privado de Railway.

`SYNTHETIC_PRODUCT_PATH` y `SYNTHETIC_ISBN` deben apuntar a un libro estable, con portada y posibilidad de comprar dos unidades. Si se retira el libro o cambia su disponibilidad, la prueba debe fallar y el operador debe elegir otro caso estable. No se crean productos ficticios automáticamente.

## Variables de las aplicaciones

```text
STORE_TELEMETRY_ENABLED=true
OTEL_SERVICE_NAME=storefront  # medusa en el backend compartido; medusa-<tienda> en un backend por tienda (ADR 0002)
OTEL_EXPORTER_OTLP_METRICS_ENDPOINT=https://collector-production-17eb.up.railway.app/v1/metrics
OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=cumulative
OTEL_EXPORTER_OTLP_METRICS_HEADERS=Authorization=Bearer <secreto>
STORE_TELEMETRY_ORIGIN=https://literaria.com.co
```

`TELEMETRY_TOKEN` en `collector` contiene el mismo secreto. No usar prefijos `NEXT_PUBLIC_` para estos valores. Rotar actualizando receptor y emisores de forma coordinada. Los Dockerfiles de aplicación copian el agente compilado a `/opt/literaria-telemetry` y lo precargan; cualquier `NODE_OPTIONS` adicional debe conservar `--require=/opt/literaria-telemetry/preload.cjs`.

El layout de Next carga `/api/telemetry/client.js` cuando está habilitado el agente. Este atiende la ruta y `/api/telemetry` antes del enrutador de Next; no modifica rutas de compra ni sus validaciones.

## Alertas y respuesta

| Alerta | Condición inicial | Respuesta |
|---|---|---|
| StoreUnavailable | Comprobación externa falla 3 min | Confirmar desde otra red; revisar DNS, TLS y despliegues |
| StoreHighErrorRate | >5% 5xx durante 5 min, al menos 20 solicitudes en ventana de 5 min | Revisar servicio, rutas, dependencias y último despliegue |
| StoreHighLatency | p95 >2 s durante 10 min, mismo mínimo de tráfico | Comparar por recorrido, concurrencia y dependencia Medusa |
| StoreTelemetryMissing | Falta señal de un servicio durante 5 min | Revisar agente, token y colector; no interpretar ausencia como salud |
| StoreCertificateExpiring | Certificado vence en menos de 14 días durante 1 h | Revisar renovación y dominio |
| StorePurchaseJourneyFailed | Resultado del recorrido fallido durante 7 min | Consultar paso fallido y captura privada |
| StoreSyntheticStale | No hay recorrido reciente durante 75 min, sostenido otros 5 min | Revisar servicio del navegador |
| StoreMonitoringTargetDown | Un destino de Prometheus no responde 3 min | Revisar el componente de monitoreo |

Umbrales iniciales, pendientes de calibración con tráfico real. `Watchdog` permanece activo deliberadamente; está preparado para un observador externo futuro y se excluye del panel de incidentes. No se ha conectado un observador externo. Una caída general de Railway puede detener también el monitoreo.

## Desarrollo y despliegue

La fuente canónica del agente está en `agent/`. Las copias `apps/libreria/apps/{backend,storefront}/telemetry` permiten construir cada aplicación con su contexto Docker independiente.

```sh
cd apps/monitoring/agent
npm ci --ignore-scripts
npm run build
cd ../..
python3 apps/monitoring/sync-agent.py
python3 apps/monitoring/sync-agent.py --check
node --test apps/monitoring/tests/*.test.cjs
```

Validar configuración y reglas con `promtool check config` y `promtool test rules apps/monitoring/prometheus/alerts.test.yml`; validar el colector con `otelcol-contrib validate` y Alertmanager con `amtool check-config`.

Para publicar un servicio de monitoreo ya provisionado:

```sh
python3 apps/monitoring/deploy-service.py grafana --project ab76e0cb-2e66-40a8-9468-92c88337d275
```

Este comando prepara un archivo independiente y explícito, sin incluir secretos ni dependencias locales. Mantener las versiones de imágenes fijadas y revisar actualizaciones. La configuración de despliegue usa el formato `railway.json` compatible actualmente; la CLI anuncia su retiro el 1 de diciembre de 2026, por lo que debe migrarse antes a la configuración de infraestructura soportada por Railway.

Para pausar la instrumentación: `STORE_TELEMETRY_ENABLED=false` y volver a desplegar cada aplicación. Las alertas de ausencia de telemetría se activarán si no se silencian durante el mantenimiento. No eliminar volúmenes para pausar servicios.

## Entrega inicial

Se instrumentó una copia del artefacto que estaba activo en cada aplicación; no se incluyeron las modificaciones ajenas pendientes en el árbol local. La primera entrega del backend reutiliza su JavaScript ya compilado y el lockfile de dependencias productivas del contenedor original. Los siguientes despliegues normales deben usar los Dockerfiles del repositorio, que ya incluyen la misma instrumentación.
