# Inventario local: cobertura de integración

Las pruebas nuevas se ejecutaron de forma específica contra QA real antes del gate final. La aprobación de publicación exige que todas pasen sobre un commit limpio; este documento no reemplaza el recibo del gate.

| Casos | Evidencia automatizada | Alcance |
|---|---|---|
| Permisos, integridad, repetición, rollback, ausentes y COP | `test/quality/tests/integration/test_local_inventory.py` (8 casos) y `bookstore_imports.local_inventory_integration_tests.run` | API y transacciones ERP reales. Conflictos de aplicación simultánea reintentados de forma acotada. |
| Identidad, primera publicación, fuentes incompletas, ambos agotados y reposición | `test_local_supply.py` | Directus, Akeneo, Medusa y publicación real; mantiene producto/variante. |
| Última unidad, snapshot/reserva y alta simultánea | `test_local_supply.py` y `test-local-supply.cjs` | Compras y reservas HTTP concurrentes; carreras del módulo y PostgreSQL. |
| Agotamiento, despacho parcial, cancelación, snapshot atrasado | `test_local_supply.py` y `test-local-supply.cjs` | Pedidos/fulfillments reales Medusa, rechazo 409 y cantidades/contadores. El lado ERP de entrega acumulada se comprueba por separado; no simula una caída distribuida en cada posible paso. |
| Compensación | `test-local-supply.cjs` | Ajuste inverso del módulo y rollback transaccional. No fuerza un fallo de todo el workflow HTTP después de cada efecto remoto. |
| Compra mixta y ERP | `test_local_supply.py`, `test_local_journey.py` | Dos líneas, precios y reservas separados; propagación por worker real. La preparación del catálogo de la prueba hace de puente con snapshots explícitos. |
| Destino y calendario | `test_local_journey.py`, suite nativa ERP | Bolsa sin ciudad/Bogotá/Medellín, fechas del pedido ERP con feriado; regla viernes 2026-10-30 con feriado 2026-11-02 para plazos 1/5/15. No cambia el reloj del servidor para crear un pedido fechado artificialmente. |
| Visual y accesibilidad | `test_local_journey.py` y suite visual | Selector y bolsa en 1280/360 px, precios/plazos y cantidades positivas; referencias de cinco páginas en escritorio/móvil. No equivale a una aprobación visual manual de cada posible fallo remoto. |

## Comandos incluidos en el gate

`make qa-pr-check` con alcance `full` ejecuta las suites HTTP y, desde `run.py`, las nativas Frappe y Medusa. Nunca usa producción. Los informes específicos de esta sesión están en `.local-quality/completion-20261031/`; los informes finales deben conservarse por ejecución.

No habilitar stock local en producción por una prueba parcial: exigir gate aprobado, despliegue verificado y conciliación del saldo y contador ERP/Medusa antes de activarlo.
