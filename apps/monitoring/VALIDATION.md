# Verificación inicial — 20 de octubre de 2026, Bogotá

- Next.js y Medusa desplegados y saludables; ambos exportan métricas OTLP acumulativas a Prometheus a través del colector autenticado.
- Grafana `/api/health`: base de datos OK. Fuente Prometheus: consulta correcta. Panel `literaria-store` aprovisionado.
- Las tres comprobaciones públicas (inicio, catálogo y salud Medusa) devuelven `probe_success=1`.
- Recorrido Playwright completo aprobado: búsqueda ISBN, ficha, portada, precio, añadido a bolsa, cantidad 1→2→1 y retirada. Primera ejecución: 5,09 segundos. Es una medición de esa ejecución, no un compromiso de rendimiento.
- Todos los destinos de Prometheus responden; contador HTTP e histogramas recibidos de ambos servicios.
- Ninguna alerta de incidente activa en la comprobación final. `Watchdog` permanece activo por diseño.
- El receptor OTLP sin token devuelve 401. El script de navegador se sirve por HTTPS y está incluido en el HTML de producción.
- Pruebas del agente: 2 aprobadas, incluyendo respuestas reales 200/503, interrupción de conexión, aislamiento de tráfico sintético, origen RUM, validación de payload, exportación OTLP y ausencia de identificadores privados.
- `promtool check config`, pruebas de reglas (errores sostenidos y exclusión por poco tráfico/sintéticos), `otelcol-contrib validate`, `amtool check-config` y sincronización de contextos Docker: correctos.
- Dependencias nuevas de agente y navegador sintético: auditoría de instalación sin vulnerabilidades reportadas.

No se ejecutaron cobros, pedidos ni la suite de PR completa. La validación de errores 503 se hizo en el servidor de prueba local, sin inducir errores en la tienda. Las métricas RUM requieren navegaciones reales para acumular una muestra útil; no se inventaron valores de compradores.

La entrega activa conserva el código que estaba desplegado en las aplicaciones. Las modificaciones ajenas pendientes en el repositorio no se incorporaron a esos artefactos.
