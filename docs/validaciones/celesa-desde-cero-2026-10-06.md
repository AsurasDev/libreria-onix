# Prueba de Celesa desde cero — 6 de octubre de 2026

Estado: importación y bloqueo de publicación comprobados. La comprobación de
publicación visible está pendiente de definir disponibilidad, plazo y costos de
importación. No se han inventado condiciones comerciales para los libros reales.

## Alcance y recuperación

Se vació el catálogo de producción de ERPNext, Directus, Akeneo y Medusa,
incluidos pendientes, extracciones anteriores, archivos editoriales y categorías
de autores/editoriales de Medusa. Se conservaron cuentas, proveedores,
configuración, tipos de cambio y estructuras de las integraciones.
Se retiraron cuatro entradas de stock de demostración ya canceladas y sus
asientos anulados. No existían pedidos, entregas ni facturas comerciales.

Antes de eliminar se guardaron respaldos de ERPNext, Directus, Akeneo, Medusa,
n8n y MinIO. La copia de ERPNext también se descargó al equipo. Los archivos y
pruebas detalladas están en `.production-integration/clean-e2e/` (privado).

La limpieza generó trabajos diferidos de ERPNext que bloquearon su reinicio.
Se retiraron exclusivamente 3.743 trabajos de borrado de enlaces del catálogo
anterior, y se verificó el nuevo despliegue de ERPNext en estado SUCCESS.

## Carga original

Archivo: `busqueda_articulos (3).csv`, mismo contenido del proveedor Celesa.
Nuevo lote: **CELESA-IMP-00005**. Resultado: **Importado**, 1.297 filas válidas,
0 errores, 1.297 artículos nuevos, 1.297 ofertas, 0 cambios de stock, 0 publicados.
La repetición del mismo lote no creó artículos ni ofertas adicionales.

## Controles de publicación

Medusa exige, para las ofertas Celesa:

1. Extracción de la editorial completada y relacionada con el libro correcto.
2. Metadatos esenciales aprobados y reflejados en Akeneo: título, autor,
   editorial, sinopsis, portada, páginas, formato y fecha. Los datos coincidentes
   de ambas plataformas y la portada de Directus se comprueban antes de continuar.
3. Precio COP aprobado y vigente enviado por ERPNext.
4. Existencias propias positivas, o proveedor confirmado disponible bajo demanda
   con plazo de entrega positivo, según la modalidad del artículo.

Los campos opcionales no se inventan: subtítulo, foto del autor, logotipo,
temas y muestra PDF no bloquean por sí solos el catálogo de Anagrama.
Las portadas se importan a Directus y se reutilizan al repetir la extracción.
La aprobación editorial de Directus no equivale a publicación en la tienda.

## Evidencia de producción

| Libro | ISBN | Antes de extraer | Después de extraer y sincronizar | Tienda |
|---|---|---|---|---|
| Las gratitudes | 9788433980830 | Borrador, esperando metadatos | Borrador, esperando precio | Oculto |
| Pajaritos preñados | 9788433950819 | Borrador, esperando metadatos | Borrador, esperando precio | Oculto |
| Koljós | 9788433949097 | Borrador, esperando metadatos | Borrador, esperando precio | Oculto |

En los tres casos se comprobaron extracción completada, producto habilitado en
Akeneo, portada pública HTTP 200 con tipo imagen y Medusa `draft/awaiting_price`.
La API pública y la pantalla del frontend mostraron **0 libros** tras importar y
después de completar los metadatos. Los casos positivos de las reglas y las
condiciones negativas se cubrieron además con 13 pruebas de Medusa y 8 del
extractor; compilación de Medusa correcta.

No se ha validado todavía la transición a producto visible ni la retirada por
falta de disponibilidad en producción: falta configurar los datos comerciales.
El archivo no informa disponibilidad, plazo ni costos de importación. Los precios
netos y sin IVA importados se conservan separados del precio final de venta.

## Versiones verificadas

- Medusa: `c70e1557-e61e-45a8-9b0c-f4deb9c30539`.
- ERPNext: `8422e7a6-fa70-4eb9-8b7d-477867fb632a`.
- Extractor: `d0a7a590-d03b-4bee-aa7b-23ec4982a0cd`.

Los tres despliegues están en SUCCESS. El extractor continuará con los demás
pendientes; completar tres controles no significa haber enriquecido los 1.297.

A las 17:10 de Bogotá se verificaron **1.297 pendientes recibidos**, sin ISBN
repetidos ni editoriales diferentes de ANAGRAMA. Quedaron 0 ofertas por enviar
en ERPNext. Reimportar el mismo lote volvió a devolver `Importado` sin cambios.
La API pública continuó con 0 productos visibles.

Se detectó una ficha bloqueada correctamente por dato esencial ausente:
**Nada se opone a la noche**, ISBN 9788433977366. La ficha de esa edición en
Anagrama no publica fecha: `datePublished` es nulo, el campo interno `fecha`
es nulo y el rótulo PUBLICACIÓN tampoco tiene valor. No se tomó la fecha de
otra edición ni el año del pie de página. El pendiente conserva el motivo
`Metadatos esenciales ausentes: publication_date` y permanece oculto.
[Revisar pendiente](https://directus-production-664a.up.railway.app/admin/content/pending_books/cdb3fbb1-d9b4-40b8-8244-7e1707a06ed7).
