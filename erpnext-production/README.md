# ERPNext en producción

Despliegue en el entorno `production` del proyecto Railway `libreria-medusa`.
ERPNext v16.36.1, MariaDB 10.6 y Redis 7.2 tienen servicios y volúmenes propios.
El contenedor ERPNext reúne web, websocket, colas, scheduler y el puente de
comercio bajo supervisor; se mantiene una réplica porque comparte un volumen.

`prepare.py` copia los siete módulos de integración de `../erpnext-local/scripts`.
Ejecutarlo antes de desplegar para mantener la misma regla probada en local.
`production_init.py` crea únicamente la empresa y el almacén de pruebas y dos
proveedores ficticios. No importa los libros ni pedidos de la demostración local.

Los secretos se generan en `.production-integration/erpnext-secrets.json` del
proyecto libreria-onix, con permisos 0600 e ignorado por Git. No se incluyen en
la imagen. La cuenta Administrator usa la contraseña generada allí; la cuenta
API de contrato tiene roles operativos de inventario y ventas. El puente usa una
cuenta Directus con acceso de lectura/creación únicamente a la colección books.

El proceso diario consulta SFC y BCE desde las 12:15 America/Bogota. Persiste
Currency Exchange, Book Daily FX e Item Price. La regla sigue siendo:

`(PVP EUR + importación EUR) × (TRM COP/USD × USD/EUR) + importación COP`

Se redondea al peso superior. Las referencias incluyen fecha y fuente; errores
no escriben tasas parciales. Reintenta cada 15 minutos. Los pedidos conservan su
precio de compra. Solo se sincronizan artículos con la integración activada.

Pruebas de producción: `../integration-tests/production/scripts/run-erp-contracts.mjs`.
Los contratos crean un grupo nuevo de cinco libros ficticios y retiran su
publicación al terminar, conservando documentos y existencias para auditoría.
No crean pagos, facturas ni mensajes a proveedores.

Antes de actualizar: guardar backup de la base y archivos del sitio mediante
`bench --site frontend backup --with-files` dentro del servicio ERPNext. Copiar
los backups fuera del servicio para recuperación ante pérdida de volumen.
Los volúmenes persistentes no sustituyen una política de copias externas.

## Importación Celesa

La app `bookstore_imports` se prepara desde `../erpnext-local/bookstore_imports`
y se instala en web y workers con la imagen. Abrir `/desk/celesa-import`.

1. Crear una importación y adjuntar el CSV original de búsqueda de Celesa.
2. Guardar y pulsar **Analizar archivo**. La vista muestra las primeras 100 filas;
   el campo Análisis completo conserva todas las filas y los errores.
3. Corregir el CSV si hay errores y analizar de nuevo. La importación bloquea
   archivos con errores; no descarta filas silenciosamente.
4. Pulsar **Importar libros y ofertas** y luego **Actualizar estado**. Se procesa
   en la cola long; una transacción aplica el archivo completo o revierte todo.

Formato: CSV delimitado por `;`, UTF-8 o Windows-1252, precios con coma decimal,
columna final vacía opcional. Máximo 10 MB / 20.000 filas. Se valida el dígito de
control del ISBN-13 y se eliminan espacios no separables. ISBN repetidos bloquean
todas sus apariciones para revisión.

`PRECIO NETO` alimenta Item Price de compra, lista **Celesa EUR**, proveedor
**Celesa**. `PRECIO S/IVA` queda en **Book Supplier Offer**, separado del costo;
no se infiere IVA ni se utiliza automáticamente como PVP final. EUR es la
configuración del proveedor, pues el CSV no declara la moneda.
La oferta conserva todos los metadatos originales, línea, lote y fecha de carga.
No informa stock, plazo ni importación: disponibilidad **Desconocida**.
No se eliminan ofertas ausentes de archivos posteriores (actualización parcial).

Libros existentes se identifican por ISBN ecommerce, código o código de barras;
se conserva su título, estado, precios de venta, stock y otros proveedores.
Los nuevos se crean con sincronización ecommerce desactivada. Publicación,
enriquecimiento en Directus, elección de oferta y aprobación de precios siguen
siendo pasos posteriores explícitos. La carga no crea movimientos de inventario.
La repetición del mismo lote ya importado no hace cambios; otro lote actualiza
la misma oferta y precio del proveedor, sin duplicarlos.

Validación local: 8 pruebas del parser y 9 comprobaciones sobre documentos nativos
(con rollback): revisión, creación, repetición, conservación de condiciones,
stock, publicación, precios separados, archivo modificado y permisos.

Desplegado y verificado en producción 2026-10-06: deployment
`a90dd115-6089-4d90-806a-47b9a2d2fe5d` SUCCESS. Lote `CELESA-IMP-00004`,
1.297 filas válidas, 0 errores, estado Revisado (sin aplicar al catálogo).
Prueba visual: vista previa y botón de importación presentes, sin errores JS.
Acceso anónimo al análisis rechazado con 403. La comprobación conservó los
cuatro artículos históricos desactivados y no creó libros activos.

## Libros pendientes en Directus

`pending_books` recibe ISBN (`isbn13`) y editorial (`publisher`) de los metadatos
originales de **Book Supplier Offer**. También registra proveedor, artículo ERP
 y lote de origen. No crea fichas completas ni publica en ecommerce.
El worker de comercio envía lotes de 100 ofertas pendientes, independientemente
de la activación del ecommerce. Lee primero `books` y `pending_books`: si el ISBN
ya está en cualquiera, no inserta otra fila. La colección tiene índice único ISBN.
Una respuesta HTTP perdida se reconcilia leyendo de nuevo antes de reintentar.
Las marcas locales se confirman después de la escritura remota. Reimportar Celesa
vuelve a comprobar el ISBN, sin sobrescribir editoriales ya presentes en Directus.

Esquema y permisos de la cuenta de integración:
`integration-tests/production/scripts/setup-pending-books.mjs` en libreria-onix.
Permisos mínimos añadidos: read/create en pending_books; no publicación pública.
La cola conserva sus filas cuando se crea posteriormente la ficha completa;
resolver o archivar esos pendientes es un paso editorial separado.

Verificado 2026-10-06 en deployment `04a5187c-46a7-4614-b82a-c83ef9284f11`
(SUCCESS): 1.297 ofertas → 1.297 pendientes, 0 ISBN duplicados, 0 editoriales
inconsistentes, 0 faltantes. Repetición de 10 ofertas: 0 escrituras nuevas.
El índice único rechazó una inserción duplicada real sin modificar el original.
La colección rechaza lectura anónima (403). Pantalla verificada con columnas ISBN,
Editorial, Proveedor de origen y Carga de origen. Seis pruebas unitarias del envío
y ocho del parser aprobaron. El catálogo books permaneció vacío.

### Referencia del precio original en tienda

El snapshot incluye `original_price_reference` para precios diarios aprobados: PVP base EUR del artículo, moneda, COP por EUR y fecha del registro `Book Daily FX` identificado por `price_approval`. Medusa conserva este objeto en `erpnext_original_price_reference` y lo proyecta al producto. La ficha de la tienda lo muestra solo para importación bajo demanda sin existencias propias; indica que el total en COP incluye importación. La referencia se limpia cuando no existe un cálculo diario aprobado, evitando reutilizar tasas anteriores de otro precio.
