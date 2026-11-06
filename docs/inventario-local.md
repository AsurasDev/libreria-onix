# Carga de inventario local

**Estado al 1 de noviembre: implementación validada en el entorno QA y servicios desplegados; configuración operativa de inventario local en producción pendiente de verificar. No cargar existencias reales hasta cerrar esa comprobación.** Docker fue recuperado y la suite completa incluye pruebas reales de importación ERP, reservas, snapshots y compra mixta con datos controlados. El estado SUCCESS de Railway no sustituye la comprobación de bodegas, calendario y conexión ERP → Medusa en producción.

## Archivo

Descarga [inventario-local.csv](plantillas/inventario-local.csv). Está vacío a propósito: no incluye cantidades ni precios ficticios.

Las columnas, en ese orden, son `isbn,cantidad,precio_cop`. Guarda CSV UTF-8, separado por comas. El ISBN debe ser de 13 dígitos y tener dígito de control válido. Cantidad es un entero no negativo. Precio COP es positivo, sin separadores de miles, con punto decimal opcional y hasta dos decimales. No se convierte desde euros. No repitas un ISBN en el mismo archivo: ambas filas se marcarán como error.

Cada cantidad representa el **saldo absoluto** de ese libro en la bodega seleccionada, no una entrada adicional. Repetir la misma carga aplicada devuelve su conciliación original. Para cambiar una cantidad, crea otra carga y vuelve a revisar. Si un libro no aparece en el archivo, su stock se conserva. Para agotar un libro, inclúyelo con cantidad cero y precio COP válido. Esta política es distinta del catálogo completo de Celesa.

## Flujo previsto en ERPNext

Después de desplegar y validar, abre `/desk/local-inventory-import` en el ERP de la librería y crea una carga. Elige empresa y bodega local, guarda y adjunta el CSV a esa misma carga. Usa **Revisar archivo** y comprueba cantidades actuales, cantidades nuevas, precios y errores por fila. No se aplicará ninguna fila mientras existan errores. Si cambian el archivo, la bodega o las existencias revisadas, será necesario revisar de nuevo.

Al elegir **Aplicar inventario**, ERPNext creará una conciliación de stock nativa y conservará su enlace. Una carga aplicada es inmutable. Los libros deben existir previamente en el catálogo: este archivo no crea títulos, autores ni otros metadatos. La cuenta necesita permisos de inventario/compras y permisos sobre los documentos utilizados.

Si falta el costo de valoración de un saldo positivo, registra el costo real en ERP antes de cargar. El precio de venta no se usa como costo. Si hay reservas activas, resuélvelas antes de conciliar; no reduzcas saldos comprometidos. Un libro ya vinculado a una bodega local requiere traslado explícito para cambiarla, no una carga que deje existencias en dos lugares sin revisión.

## Disponibilidad y entrega

Local y Celesa serán variantes del mismo libro, con precios y existencias independientes. Local se preseleccionará cuando tenga stock. La elección conservará su variante y precio al añadir a bolsa; agotar local no autoriza pedidos bajo demanda ni cambia silenciosamente a Celesa.

Antes de conocer ciudad, la ficha informa ambos plazos locales. Bogotá: aproximadamente **1 día hábil**; otras ciudades de Colombia: aproximadamente **5 días hábiles**. Celesa: **15 días hábiles**. Bolsa y checkout usan la ciudad de la dirección de entrega y la variante de cada línea; un pedido puede contener ambos orígenes.

## Configuración operativa pendiente de validar

La bodega ERP local debe corresponder a una única ubicación Medusa marcada `supply_type=local` y `erpnext_warehouse` igual al nombre real. No reutilices el inventario de Celesa. Configura un calendario de feriados y días hábiles en la empresa ERP. Las entregas Celesa deben usar una bodega distinta de la local; el adaptador dispone de `ERP_CELESA_WAREHOUSE`. Esta configuración no crea recepciones del proveedor ni existencias automáticamente.

El flujo preparado separa precio local de la tasa diaria y de los costos de importación. Los snapshots son saldos absolutos. No habilitar hasta probar concurrencia de reservas, reposición/agotamiento, rollback, repetición sin duplicados, precio elegido y propagación completa. Ninguna prueba debe inventar stock en producción ni realizar compras reales.

## Validaciones actuales y límites

La validación QA documentada en [PROGRESS.md](../PROGRESS.md) incluye ERP CSV (8), pruebas nativas ERP (3), módulo Medusa/PostgreSQL (9), HTTP local (7), publicación y agotamiento (2), interfaz mixta (4) y compra mixta ERP (1). El gate completo también ejecutó pruebas unitarias, contratos, integración, E2E, comparación visual y presupuestos de rendimiento. Son pruebas con servicios aislados y datos controlados; no son compras ni existencias reales en producción.

El 31 de octubre se verificó que backend, ERPNext y las tres tiendas tenían despliegues SUCCESS en Railway. Falta certificar la configuración operativa de producción descrita arriba y la disponibilidad del formulario y la plantilla en el ERP real. No se recibieron cantidades ni precios de inventario físico: no se cargó stock ficticio para suplirlos.

## Reducciones de reserva durante despacho parcial

Medusa 2.15.3 valida disponibilidad antes de reducir una reserva. Tras descontar stock en un despacho parcial, el saldo disponible puede ser temporalmente negativo hasta liberar las reservas correspondientes. `apps/libreria/backend/scripts/patch-inventory-release.cjs` corrige solo esa comprobación transitoria para reducciones en la misma ubicación. No cambia el `allow_backorder` almacenado, ni permite incrementos o traslados sin validar. Los triggers PostgreSQL siguen limitando el stock comprometido. El parche comprueba versión y texto exactos y falla si cambia la dependencia; Docker lo aplica en las etapas de construcción y dependencias productivas. La suite nativa exige despacho parcial y backorder desactivado.

La primera carga de una instalación ERP sin movimientos usa `Opening Stock` y la cuenta temporal de apertura que devuelve `get_difference_account` de ERPNext. Las cargas posteriores usan `Stock Reconciliation` y su cuenta ordinaria. Esto permite verificar la importación desde una instalación vacía sin sembrar movimientos contables artificiales.
