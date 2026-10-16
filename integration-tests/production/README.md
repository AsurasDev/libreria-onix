# E2E de producción con retención opcional

La prueba de producción usa Playwright y credenciales locales de `.env`; ese
archivo está ignorado por Git y no forma parte de los despliegues. Las URLs,
credenciales y nombres estables del proyecto, servicios y workflows se leen
exclusivamente del entorno; ningún ID interno de Railway se codifica en la prueba.

Crea los mismos cinco ISBN canónicos de `../fixtures/catalog.mjs`, carga cuatro
assets por libro en Directus (portada, foto, logo y PDF); cada escritura dispara el
Event Hook firmado que ejecuta por webhook el flujo 01. La prueba confirma que no hay
temporizador y completa `marketing_copy` en Akeneo. Después crea o actualiza inventario mediante la
API Admin nativa de Medusa en `warehouse-co`.

El resultado esperado son cinco productos publicados: el PVP EUR se convierte con
la equivalencia EUR/COP persistida (3800 en esta prueba), Medusa guarda el precio
COP nativo y `catalog_sync_status=ready`. La prueba exige que el storefront muestre
precio, stock, metadatos e imágenes. El workflow 02 permanece retirado y no se
despliega ni ejecuta.

## Preparación y ejecución

```bash
cd integration-tests/production
cp .env.example .env
npm install
npm run install-browser
npm run test:prod
```

Por defecto se conserva la última ejecución para inspección. Al ejecutar de nuevo,
el runner limpia primero el manifiesto anterior —incluidos productos,
inventario, ficheros/objetos Directus y relaciones— y crea una nueva:

```bash
npm run test:prod
npm run test:prod
```

Para limpiar inmediatamente tras una ejecución correcta:

```bash
RETAIN_LAST_RUN=0 npm run test:prod
```

La limpieza manual usa el manifiesto exacto y es idempotente:

```bash
MANIFEST_PATH=/ruta/al/manifest.json npm run cleanup
```

Los artefactos quedan bajo `.production-integration/<run-id>/`. No se ejecutan
pruebas contra producción durante validaciones unitarias: `npm run test:unit`
comprueba fixtures, retención, URLs de imagen, el contrato webhook y el retiro del workflow 02.

## Contratos ERPNext y precios diarios (producción)

Desde la raíz de libreria-onix, con el `.env` de producción existente:

```sh
node --env-file=integration-tests/production/.env integration-tests/production/scripts/run-erp-contracts.mjs
```

Este comando es independiente del antiguo runner de cinco ISBN canónicos:
no borra su lote retenido ni fija una tasa EUR/COP de 3800. Usa la observación
real de SFC/BCE almacenada por ERPNext y la fórmula PVP más importación.

Crea cinco ISBN sintéticos nuevos, nombres `[PRUEBA ERP]`, en el grupo ERP
`Pruebas Contrato`, empresa `Pruebas Integracion Libreria`, almacén `Pruebas
Contrato - PIL`: importado por demanda, importado mixto, proveedor local con
existencias, proveedor local por demanda e inventario propio.

Verifica autenticación, rechazo de ISBN inválido, esquema de borrador,
propagación ERPNext → Directus → Akeneo → Medusa, conservación de identidad,
precio nativo COP, disponibilidad y permiso de encargo en la API pública.
Verifica además una edición en origen sin cambiar el producto ni la variante.

Al finalizar devuelve el grupo a borrador y verifica su retirada en Akeneo y
Medusa. Conserva documentos ERP y manifiesto para auditoría. No crea pagos,
facturas ni comunicaciones externas. Un fallo devuelve código distinto de cero;
los registros creados se identifican en `.production-integration/ERP-PROD-*/`.
Las URLs permitidas son explícitas y no utiliza la suite local quitando sus
restricciones de entorno.

La consulta diaria se ejecuta dentro del servicio ERPNext de Railway a partir de
las 12:15 America/Bogota, independiente del equipo local. Solo se aplica a los
artículos habilitados. Tasas: Currency Exchange y Book Daily FX. Precios: Item
Price, lista Ecommerce COP. La cuenta de prueba y los secretos no se publican
en este repositorio.

### Ejecución verificada del 4 de octubre de 2026 (Colombia)

Lote `ERP-PROD-20261005030937`: ocho comprobaciones de contrato aprobadas
(nueve tests TAP contando el contenedor principal), cero fallos ni omisiones.
La retirada se comprobó también con cinco respuestas HTTP 404 en la API pública.

| Libro ficticio | Modalidad | Precio comprobado COP | Existencias ERP |
| --- | --- | ---: | ---: |
| El faro de papel azul | Por demanda | 56,769 | 0 |
| Cartas del jardin invisible | Mixto | 63,118 | 3 |
| La ciudad de los relojes dormidos | Inventario | 42,000 | 4 |
| El mapa de las nubes pequeñas | Por demanda | 35,000 | 0 |
| Una biblioteca bajo la luna | Inventario | 28,000 | 2 |

Las fichas están en borrador al finalizar. Las cantidades son existencias de
prueba conservadas, no mercancía real. El contrato no realiza cobros ni prueba
el proveedor de pagos de producción.

Evidencia: `.production-integration/ERP-PROD-20261005030937/`
(manifiesto, TAP, resumen y comprobación de retirada pública).
