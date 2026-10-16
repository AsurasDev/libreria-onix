# Costos de importación por ejemplar — Celesa

La carga conserva el CSV original del proveedor. En **Celesa Import** se agregan costos en EUR y COP por ejemplar y una tabla de excepciones por ISBN. Cada excepción sustituye ambos valores para ese libro. No son costos totales del lote ni del pedido.

## Uso

1. Abrir la carga existente `CELESA-IMP-00005` o crear una carga nueva.
2. Indicar **Costo por ejemplar EUR** y **Costo por ejemplar COP**. Agregar las excepciones por ISBN, si existen.
3. Marcar **Confirmo los costos de importación**. Un cero confirmado es válido; sin confirmación no se aplican costos.
4. Dejar **Reemplazar costos ya configurados** desmarcado para preservar valores anteriores.
5. Para una carga importada: guardar, **Revisar costos**, comprobar la vista previa y **Aplicar costos revisados**. Para una nueva: guardar, **Analizar archivo** e **Importar libros y ofertas**.

La oferta de Celesa conserva los costos, la carga de origen y su fecha de actualización. Los campos usados por el cálculo del libro se actualizan solo cuando es bajo demanda y su proveedor seleccionado es Celesa o aún no tiene proveedor seleccionado. Libros de stock, híbridos o con otro proveedor conservan su configuración comercial; la vista previa lo señala.

## Precio

`ceil((PVP EUR + importación EUR) × EUR/COP + importación COP)`

Se usa la tasa existente de **Book Daily FX** para la vista previa y se muestra su fecha. Es una referencia, no aprobación del precio. El cálculo diario vigente toma los costos del Item cuando ya está activado para ese libro. La carga no activa el cálculo diario, no reemplaza el PVP por el precio neto de compra, ni confirma disponibilidad o plazo. Si falta el PVP, tasa o costos, la vista previa indica el pendiente. La publicación conserva los controles de precio, disponibilidad y metadatos existentes.

## Validación

- 8 pruebas del lector CSV y 17 comprobaciones locales de integración: creación y repetición, conservación de configuración comercial, costos por ISBN, cero confirmado, revisión invalidada por cambios, valores negativos, ISBN ajeno, permisos, ausencia de stock y publicación.
- Copia de seguridad de producción previa: `20261006_181034-frontend-*` en el volumen de ERPNext.
- Despliegue final verificado SUCCESS: `5448a74a-da19-4c25-b406-583c53555750`.
- No se suministraron importes reales: los costos de producción permanecen pendientes.
- Prueba transaccional en producción sobre un libro de la carga: persistencia de costos en oferta e Item correcta y rollback verificado; 1.297 filas originales conservadas, cero ofertas con costos confirmados al finalizar. Ejemplo exclusivamente transaccional: PVP EUR 20 + importación EUR 2 + COP 3.000, tasa 3.617,101082 COP/EUR, resultado COP 82.577. No se conservaron estos importes de prueba.

- Prueba del lote completo en producción, descartada mediante rollback: 1.297 ofertas y 1.294 Items actualizables; tres configuraciones comerciales existentes preservadas. Duración total: 55,93 segundos. Sin cambios de stock ni publicaciones. Se comprobó al finalizar que la confirmación del lote seguía desactivada y las ofertas conservaban sus costos pendientes.
- Formulario verificado en navegador autenticado: sección de costos antes de la vista previa, campos EUR/COP, excepciones por ISBN y controles de confirmación/reemplazo.
