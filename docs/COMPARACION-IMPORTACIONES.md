# Compras locales e importaciones · ejemplos comparables

Los dos sistemas contienen el mismo caso, añadido a los nueve libros originales. **Todos los proveedores, ediciones, precios, gastos y tasas de cambio son ficticios.** La tasa configurada para la demo es **1 EUR = 4.500 COP**, con fecha de la carga. No es una cotización de mercado ni una TRM.

## Dónde verlo

| Pantalla | ERPNext | Odoo |
|---|---|---|
| Catálogo y existencias | [Catálogo](http://127.0.0.1:8088/desk/query-report/Catalogo%20Libreria%20Demo) | [Catálogo](http://127.0.0.1:8069/odoo/action-479) |
| Precios por proveedor y moneda | [Comparar proveedores](http://127.0.0.1:8088/desk/query-report/Proveedores%20Libros%20DEMO) | [Precios de proveedores](http://127.0.0.1:8069/odoo/action-486) |
| Costos de importación aplicados | [MAT-LCV-2026-00001](http://127.0.0.1:8088/desk/landed-cost-voucher/MAT-LCV-2026-00001) | [Costos de importación](http://127.0.0.1:8069/odoo/action-487) |

Las credenciales siguen en `integraciones/erpnext/ACCESO.md` y `integraciones/odoo/ACCESO.md`.

## Un mismo libro, dos proveedores

No se duplicó el producto por moneda. Se añadieron dos nuevos títulos con ofertas de compra extranjeras y locales para cada uno:

| Libro / código | Proveedor español EUR | Equivalente COP sin importación | Oferta local COP | Precio de venta COP |
|---|---:|---:|---:|---:|
| El Aleph · DEMO-IMP-001 | €12 | $54.000 | $65.000 | $95.000 |
| Ensayo sobre la ceguera · DEMO-IMP-002 | €16 | $72.000 | $85.000 | $115.000 |

Los plazos en Odoo son 15 días para el proveedor extranjero y 2 para el local. El precio del proveedor es distinto del costo de inventario y del precio de venta.

## Compra extranjera recibida

- 10 × El Aleph a €12 = €120 = $540.000 COP.
- 5 × Ensayo sobre la ceguera a €16 = €80 = $360.000 COP.
- Total libros: **€200 = $900.000 COP**.

La orden y la recepción conservan la relación con el proveedor extranjero. ERPNext: **PUR-ORD-2026-00003 → MAT-PRE-2026-00001**. Odoo: **P00004 → WH/IN/00003**.

### Costos adicionales

| Concepto ficticio | COP |
|---|---:|
| Transporte internacional | $90.000 |
| Seguro de transporte | $18.000 |
| Servicio de gestión aduanera | $27.000 |
| **Total** | **$135.000** |

Se repartieron **por cantidad**, entre 15 ejemplares: **$9.000 COP por ejemplar**. Este criterio sirve para demostrar la distribución; en una operación real puedes elegir cantidad, valor u otro criterio disponible que represente los gastos.

La gestión aduanera es un servicio ficticio. No representa un arancel ni una tasa tributaria y no se presupone ningún tratamiento fiscal de los libros.

| Libro | Compra por unidad COP | Costo adicional por unidad | Costo final importado |
|---|---:|---:|---:|
| El Aleph | $54.000 | $9.000 | **$63.000** |
| Ensayo sobre la ceguera | $72.000 | $9.000 | **$81.000** |

El inventario de esa recepción suma **$1.035.000 COP**. Los comprobantes nativos de costos están confirmados: ERPNext **MAT-LCV-2026-00001**; Odoo **LC/2026/0001**. La recepción importada de El Aleph incorpora $90.000 de costos adicionales y la del segundo título $45.000.

## Compra local recibida

Se compraron además **5 × El Aleph a $65.000 COP = $325.000 COP**, sin costos adicionales en este ejemplo. ERPNext: **PUR-ORD-2026-00004 → MAT-PRE-2026-00002**. Odoo: **P00005 → WH/IN/00004**.

El producto es el mismo que en la importación, por lo que las existencias se combinan:

| Libro | Importados | Locales | Total físico | Valor total COP | Costo promedio unitario COP |
|---|---:|---:|---:|---:|---:|
| El Aleph | 10 | 5 | **15** | **$955.000** | **$63.666,67** |
| Ensayo sobre la ceguera | 5 | 0 | **5** | **$405.000** | **$81.000** |
| Total nuevos ejemplos | 15 | 5 | **20** | **$1.360.000** | — |

Estos dos productos usan promedio móvil en ERPNext y costo promedio AVCO en Odoo. En Odoo su categoría usa valoración contable periódica: el ejemplo verifica la valoración del inventario, no un cierre contable. Los métodos de los nueve libros originales se conservaron.

Los precios de venta siguen en $95.000 y $115.000 COP: los costos y el tipo de cambio no los modificaron automáticamente.

## Qué está hecho y qué puedes probar

- Se crearon las ofertas de ambos proveedores, las órdenes, las recepciones y los comprobantes de costos.
- **No se crearon facturas ni pagos**: no hay una demostración de saldo pendiente, pago bancario o diferencia cambiaria realizada todavía.
- Los productos nuevos quedaron libres para nuevos pedidos; no se cambiaron las entregas de los tres ejemplos iniciales.
- Puedes abrir la compra en EUR y comparar sus importes con la recepción y con el comprobante de costos en COP.
- Puedes crear una compra nueva del mismo SKU al proveedor local y comparar precio, plazo y costo final.
- La tasa ficticia configurada queda disponible para operaciones posteriores: reemplázala por una tasa apropiada antes de usar datos reales.

## Verificación y mantenimiento

Se verificaron las monedas de compra, el total EUR, la conversión a COP, el reparto de gastos, la existencia de ambos proveedores por producto, las recepciones y los valores de inventario. Las dos cargas son repetibles sin duplicar compras ni aplicar dos veces los costos.

Scripts y resultados en cada proyecto:

- `scripts/seed_imports.py`: carga incremental de estos ejemplos.
- `scripts/verify_imports.py`: comprueba esta foto inicial; sus expectativas cambiarán si realizas nuevas operaciones.
- `verification-import.log`: resultado de la comprobación.

Se realizó una copia de la base de datos de cada sistema antes de agregar el ejemplo. En Odoo está en `integraciones/odoo/backups/before-import-demo.dump`; en ERPNext se utilizó el respaldo nativo del sitio, registrado en `integraciones/erpnext/backup-import.log`.
