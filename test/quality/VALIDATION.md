# Validación inicial — 16 de octubre de 2026

Validación local con Docker/Colima (4 CPU, 8 GB), host macOS ARM y Chromium Linux AMD64 emulado. Los datos son ficticios y las aplicaciones/BD son reales. No se desplegó ni se modificó producción.

| Cobertura | Resultado |
| --- | --- |
| Backend Medusa | 130 pruebas unitarias, 14 suites |
| Modelo y adaptador Directus | 51 pruebas unitarias |
| Workflows n8n | 5 pruebas unitarias |
| Frontend | Tipos y 72 pruebas, comprobados durante la construcción de la imagen |
| Gate Python | 11 pruebas; incluye rechazo de JUnit vacío, omitido o fallido, diferencias visuales y creación de PR después de un fallo |
| Contratos + integración + E2E + rendimiento completos | 22 pruebas reales contra los servicios seleccionados |
| Comparación visual | 10 capturas: 5 páginas × escritorio/móvil |

En total: 301 comprobaciones entre las suites anteriores, sin pruebas seleccionadas omitidas. Las referencias visuales fueron inspeccionadas; se congela el SVG decorativo y se espera la respuesta real de sugerencias antes de capturar búsqueda.

`make qa-ci` terminó correctamente en **199,3 s** desde bases vacías. Su conjunto funcional rápido contiene 5 contratos, 4 integraciones core, 2 E2E, 10 comparaciones visuales y 4 pruebas de rendimiento, además de las unitarias. Los 11 controles finales del gate se verificaron también por separado contra los informes reales.

`make qa-full` terminó correctamente en **469,7 s**, también desde bases vacías. Incluyó Directus → n8n → Akeneo, creación nativa de apps/inventario/producto Medusa, visibilidad en la tienda y compra con cliente registrado; verificó reserva, despacho ERPNext y ausencia de duplicados tras ciclos reales del worker. Clonar bibliografía conserva los precios del libro original.

| Medición local en el recorrido completo | Resultado |
| --- | --- |
| LCP escritorio / móvil | 1.084 / 876 ms |
| CLS escritorio / móvil | 0 / 0 |
| Interacción de búsqueda escritorio / móvil | 337 / 289 ms |
| Mayor latencia HTTP tras calentamiento | 29,6 ms |
| Mayor respuesta medida de catálogo/búsqueda | 28.534 bytes |

Estas mediciones corresponden al catálogo de prueba y a este equipo; no representan tráfico de producción ni un tiempo prometido para GitHub Actions. Muestras completas y JUnit: `.local-quality/reports/`.

El hook `pre-push` está instalado en el repositorio raíz y sus cuatro submódulos. Se comprobó su rechazo ante cambios sin commit y el bloqueo de creación de PR cuando la validación falla. El recibo solo se emite después de aprobar todas las familias y se vincula a las fuentes exactas.

La cobertura detectó y permitió corregir un error real de checkout: la propiedad del carrito se comprobaba consultando `payment_collection_id` directamente en Cart. Ahora se resuelve el vínculo nativo `cart_payment_collection` y se verifica el propietario del carrito enlazado. La compra real local y el rechazo de carritos ajenos fueron validados.

Pendiente de activación remota: publicar las workflows y configurar `quality-gate` como check obligatorio de la rama. No se creó un PR ni se cambió la protección de GitHub. Google OAuth, cobros reales de Mercado Pago y concurrencia de migradores quedan fuera de esta validación; sus límites están descritos en la guía.
