# Catálogo completo por editorial — Celesa

En Celesa Import, marcar **El archivo es el catálogo completo disponible de esta editorial** e indicar la editorial tal como aparece en EDITORIAL. La comparación normaliza espacios, mayúsculas y acentos. Un archivo completo debe contener una sola editorial y ninguna fila inválida. Los archivos vacíos se rechazan.

La revisión enumera los ISBN ausentes y la cantidad de ofertas a retirar. Al importar, las ofertas Celesa incluidas pasan a Disponible y las ausentes de esa editorial a No disponible. Se conserva la carga de disponibilidad como origen de cada cambio. Las cargas parciales preservan las ofertas ausentes; reintroducir un ISBN en un catálogo completo lo reactiva.

No se borra el Item ni su metadata, ni se alteran existencias o ofertas de otros proveedores. La integración consulta la disponibilidad de la oferta del proveedor seleccionado. Un libro exclusivamente bajo demanda queda borrador en Medusa si esa oferta no está disponible; un híbrido con stock propio conserva la ruta de venta por inventario. Cambiar de proveedor seleccionado sigue siendo una decisión comercial explícita.

Para activar la venta desde una nueva carga se requieren las opciones de catálogo completo, confirmación de PRECIO S/IVA como PVP EUR, costos por ejemplar confirmados y plazo de entrega positivo. Solo se activa automáticamente un Item bajo demanda cuyo proveedor sea Celesa o esté vacío. El cálculo diario conserva la fórmula PVP más importación. La integración mantiene los controles de metadata completa antes de publicar.

## Pruebas locales

8 pruebas de CSV, 17 controles existentes de costos y 15 controles nuevos de catálogo: alcance editorial, normalización, activación comercial, retirada con archivo recortado, conservación de otra editorial/Item/stock, idempotencia, reactivación, carga parcial, rechazo de vacío/editorial ajena/errores y revisión invalidada por cambio de alcance.

## Producción

Despliegue ERPNext: `3e34410b-c332-47e2-97e8-ec21311f5603`.
Los respaldos locales y remotos de prueba fueron eliminados por instrucción del usuario. No se generarán nuevos respaldos para esta ejecución.
Limpieza inicial comprobada: cero libros en ERPNext, Directus, Akeneo y Medusa. Se conservó la configuración de las integraciones.

- CELESA-IMP-00006: 1.297 ISBN válidos, 1.297 Items y ofertas creados, cero movimientos de stock.
- Antes del enriquecimiento: cero productos públicos aunque los tres ejemplos tenían precio y disponibilidad ERPNext.
- Muestra completa: Las gratitudes (9788433980830, COP 79.430), Pajaritos preñados (9788433950819, COP 93.356) y Koljós (9788433949097, COP 93.356) completaron Directus/ONIX, Akeneo y publicación en Medusa. API pública y navegador confirmaron los tres.
- CELESA-IMP-00007, archivo recortado de dos filas: dos ofertas disponibles y 1.295 no disponibles. Koljós conservó sus metadatos, quedó draft/awaiting_availability y allow_backorder=false; API pública y catálogo mostraron únicamente los dos ISBN incluidos. Su página individual mostró «Libro no encontrado».
- CELESA-IMP-00008: restauración completada, 1.297 ofertas disponibles y cero Items duplicados. Koljós volvió a publicarse; API pública y navegador confirmaron de nuevo los tres libros. Se reanudó el proceso automático de comercio y el extractor de Anagrama quedó habilitado.

Evidencias privadas operativas: `.production-integration/editorial-e2e/`, con resultados de importación y aserciones. No contiene respaldos para restauración. Capturas del catálogo completo y recortado en `integraciones/erpnext/editorial-frontend-*.png` del workspace.

Directus recibió 1.297 pendientes para 1.297 ISBN únicos. Corte de avance 2026-10-06 18:40 Colombia: seis extracciones completadas, una con error y 1.290 pendientes; la cola sigue activa.

La validación de publicación es una muestra de tres libros. No equivale a afirmar que los 1.297 terminaron el enriquecimiento; el resto debe completar la cola automática y cualquier ficha incompleta permanece oculta.

Condiciones exclusivamente de prueba: PVP base PRECIO S/IVA; importación EUR 2 + COP 3.000 por ejemplar; plazo 15 días. No son condiciones comerciales confirmadas de Celesa.
