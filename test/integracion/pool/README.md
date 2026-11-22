# Pool de contratos y recorridos de integración

Este pool consulta APIs reales. No sustituye servicios con mocks para afirmar
que una integración funciona. Una dependencia ausente hace fallar la ejecución.
Solo acepta el entorno local; no utiliza las credenciales de Railway.

Desde la raíz del proyecto, con las variables de `.env.example` configuradas:

```sh
node --env-file=test/integracion/pool/.env test/integracion/pool/run.mjs contracts
node --env-file=test/integracion/pool/.env test/integracion/pool/run.mjs paths
node --env-file=test/integracion/pool/.env test/integracion/pool/run.mjs erp

# Usar directamente los contenedores de la demo, sin copiar credenciales:
python3 test/integracion/pool/run-local-pool.py all
```

Los nombres `directus`, `akeneo` y `medusa` se resuelven en la red Docker de
pruebas. Desde el host es necesario publicar puertos locales y usar esos puertos.
Nunca copiar aquí el entorno de producción. Los resultados TAP y el resumen de
cada ejecución se guardan por fecha en `.local-integration/pool/`.

## Cobertura y evidencia requerida

| Tramo | Evidencia exigida | Situación del pool |
| --- | --- | --- |
| Contratos Directus/Akeneo/Medusa/ERPNext | Autenticación real, esquema, campos, rechazo de entradas inválidas | 6 contratos aprobados contra servicios reales |
| ERPNext → Directus | Alta por API de un ISBN nuevo; único borrador sin inventar título | Alta real aprobada; identidad estable tras reintento |
| Directus → Akeneo | Mismo ISBN/título y activación coherente | Aprobado con cinco fichas reales |
| Akeneo/Directus → Medusa | Mismo ISBN, título, vínculo Directus y variante única | Aprobado con cinco fichas reales |
| Actualización de catálogo completa | Editar en origen, observar destino sin reconciliación manual y restaurar | Edición y restauración aprobadas por sincronización automática |
| TRM SFC + EUR/USD → ERPNext | Fechas de validez, unidades, cálculo cruzado, fallo sin publicar tasa inválida | Consulta oficial, carga nativa e idempotencia comprobadas |
| ERPNext → precio Medusa → tienda | (PVP EUR + importación EUR) × EUR/COP + importación COP; precio real de variante y pantalla | API y navegador real aprobados |
| ERPNext → disponibilidad Medusa | Unidades físicas menos compromisos, sin duplicar reservas web | Aprobado: 3 físicos → reserva 1 → 2 disponibles → despacho → 2 físicos |
| Compra Medusa → ERPNext | Pedido único, reserva, despacho parcial/completo y salida única | E2E real de compra y despacho aprobado; parcial nativo aprobado |
| Cancelación/reintento | Liberación, no duplicar pedidos ni movimientos | Cancelación real aprobada; reintentos del puente conservan pedido y saldo |
| E2E completo de ERP a tienda y vuelta | ISBN nuevo, enriquecimiento, precio, disponibilidad, compra y saldo final | Aprobado en API y navegador real |

La suite Playwright existente en `production/local-playwright` verifica la tienda
real y también fixtures de presentación. Las pruebas de presentación con datos
simulados no son evidencia del recorrido real. El comando Python `all` encadena pruebas monetarias y de fuentes, contratos,
recorridos reales y el navegador. Una falla interrumpe la ejecución con código no cero.
El runner Node por separado solo ejecuta pruebas API y lo indica en su resumen.

`erp` crea un artículo propio con prefijo `E2E-ERP-` y un ISBN sintético por
corrida. Se conserva para diagnosticar fallos; nunca borra movimientos contables
ni modifica los nueve ejemplos compartidos. `paths` cambia temporalmente el
título del primer fixture del entorno E2E y restaura el original, verificando
también la propagación de esa restauración.

## Regla comercial vigente

Las pruebas puras en `../../apps/inventario/scripts/tests/unit/test_commerce_policy.py`
verifican la regla solicitada, sin margen adicional:

`EUR/COP = TRM (COP/USD) × USD por EUR`

`Precio = (PVP EUR + importación EUR) × EUR/COP + importación COP`

Estos seis casos comprueban aritmética, direccionalidad, importes inválidos,
variación del euro, ISBN y reservas. No prueban que la SFC responda ni que el
precio llegue a la tienda; esa evidencia debe obtenerse con los recorridos reales.

El runner local reconstruye ahora las versiones fijadas de MinIO y mc desde
sus repositorios oficiales: los antiguos registros de imágenes no permiten la
descarga. El servidor se fija además al commit completo de la versión.

## Archivos y límites de las pruebas

- `contracts`: esquema, autenticación y rechazos, seis pruebas.
- `paths`: cinco fichas por dos tramos, idempotencia y actualización automática,
  doce pruebas. La edición/restauración espera al proceso periódico de Medusa.
- `erp`: ISBN creado mediante ERPNext y observado como borrador en las tres APIs.
- `full`: ISBN nuevo, enriquecimiento real, entrada de tres unidades, precio COP,
  checkout con proveedor de pago local, reserva y despacho de una unidad.
- `orders`: cambio/restauración de PVP e importación (EUR y COP), precio congelado
  en pedidos existentes, nueva compra y cancelación con reserva liberada.
- `run-browser.py`: lee la evidencia de `full` y verifica la ficha real, portada,
  precio, unidades y añadir al carrito. Guarda captura e informe Playwright.

No hay pagos externos ni mensajes a proveedores. No se simula que haya pasado un
día para afirmar que se observó la ejecución de mañana: se verifican el cálculo,
la consulta real de hoy, la carga idempotente y el programador instalado. Los
festivos, datos vencidos y fuentes inválidas se cubren además con pruebas puras
identificadas como tales. Las devoluciones de productos ya entregados y la
creación automática de compras al proveedor no forman parte del adaptador.
