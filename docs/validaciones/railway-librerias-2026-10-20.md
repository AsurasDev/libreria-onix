# Activación de Segundazo Libros y Filosófica en Railway

Fecha: 20 de octubre de 2026, Bogotá (21 de octubre UTC).
Proyecto: `libreria` (`6b86d28f-e338-4b4a-bb62-ee8489f183a8`). Entorno: `production`.

## Direcciones

- Segundazo Libros: https://segundazo-libros-production.up.railway.app
- Filosófica: https://filosofica-production.up.railway.app
- Inventario compartido: https://erpnext-production-4dd6.up.railway.app
- Backend compartido: https://backend-production-c60ba.up.railway.app
- n8n compartido: https://n8n-production-e7d9.up.railway.app

Los dos frontends tienen servicios separados y claves publicables exclusivas. Los canales son `sc_01M5EAPEB0P4VEB92TT6X795K0` (Segundazo) y `sc_01M5EAPGPD1EFER4AEG757H1JQ` (Filosófica). No se copió inventario de Literaria. Ambas tiendas empiezan con cero títulos.

## Cambios activados

ERPNext instala Librería de destino en Celesa Import, Stock Entry y Stock Reconciliation; identidad de artículo por librería; fotos nativas y condición de los ejemplares usados. Se conservaron como Literaria los registros anteriores sin destino. El proceso de fondo tiene configurado el origen público para las fotos.

Medusa recibe snapshots por SKU propio y reconcilia cada producto en su canal. Se configuraron CORS, retornos de pago y URLs de las tiendas. El retorno de Mercado Pago consulta el canal de la bolsa. El acceso con Google conserva su callback registrado en Literaria y deriva hacia la tienda de origen usando el estado almacenado por el servidor; no acepta un destino arbitrario enviado por el navegador.

n8n conserva activos 01 (bibliografía) y 03 (inventario Segundazo). El arranque seguro vuelve a importar credenciales desde variables, mantiene 02 desactivado y usa la autenticación nativa Basic de claves secretas Medusa. El token de entrada ERPNext → n8n usa Bearer. Las credenciales se guardan en Railway y n8n, nunca en este documento.

## Verificación

- TypeScript de backend y frontend sin errores.
- Backend: 158 pruebas unitarias, 20 suites aprobadas.
- Frontend: 86 pruebas aprobadas.
- n8n: ocho pruebas aprobadas.
- Lectura posterior de variables: canales, claves propias, CORS y activación de flujo coinciden con la configuración prevista.
- API pública de cada catálogo: cero títulos; no expone el inventario de Literaria.
- Las dos claves rechazan crear bolsas para el canal de la otra tienda (HTTP 400).
- Inicio de Google: el estado devuelve el origen correcto para cada tienda.
- n8n rechaza llamadas anónimas y snapshots inválidos.
- Metadatos nativos ERPNext confirman los selectores, fotos y condición.
- Se crearon dos artículos ERPNext temporales con el mismo ISBN sintético: uno Filosófica y otro Segundazo. Se subió una foto nativa adjunta al usado y se guardó su condición. Sus snapshots llegaron a Medusa, el usado a través del webhook real de n8n. Cada producto quedó en borrador en su canal exclusivo, pendiente de fuentes bibliográficas. Se retiraron productos, inventarios, foto y artículos temporales.
- Revisión visual de las dos páginas desplegadas: marca propia y catálogo vacío. Literaria sigue abriendo en su dominio público y muestra sus 1492 títulos.
- Los seis despliegues terminaron con estado SUCCESS; las dos tiendas, el frontend original Railway y las comprobaciones de salud de ERPNext, backend y n8n respondieron HTTP 200.

Estas comprobaciones son verificaciones de activación; no equivalen a aprobar `make qa-full`. No se realizó un cobro real ni un consentimiento personal de Google. Las cargas comerciales deben completar los requisitos de publicación documentados para cada librería.

## Operación

En Celesa Import, seleccionar `filosofica` antes de analizar la carga. Para Segundazo crear un artículo por ejemplar con `segundazo-libros`, `used`, ISBN del ejemplar usado, condición, portada y demás fotos públicas adjuntas al artículo; aprobar su precio COP y registrar la unidad física. En movimientos de stock seleccionar la librería del conjunto de artículos. No mezclar librerías en un mismo documento.

Consultar los procedimientos en `filosofica/README.md` y `segundazo/README.md`.

## Despliegues verificados

| Servicio | Despliegue | Estado |
| --- | --- | --- |
| segundazo-libros | `3afc3486-2f69-4dee-9ad6-f40723ace557` | SUCCESS |
| filosofica | `59552703-cedd-45d3-a905-486cf1a4d18a` | SUCCESS |
| backend | `265e6e99-aca5-4113-ac1e-9c74620159ed` | SUCCESS |
| ERPNext | `c92f64c5-e6b1-4a89-a8aa-88db8ea0bbfb` | SUCCESS |
| n8n | `cb3b0e2e-4e40-4087-aaf0-d9b5f1969734` | SUCCESS |
| storefront | `8eb6d95f-5952-4afb-8a1b-e543bb83e937` | SUCCESS |
