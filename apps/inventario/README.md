# ERPNext local · Librería de demostración

**Ampliación:** también hay dos libros con proveedores COP/EUR, compras recibidas y costos de importación aplicados. Consulta [la comparación de importaciones](../COMPARACION-IMPORTACIONES.md). La tabla siguiente conserva la foto de los nueve libros iniciales.

ERPNext **16.36.1** / Frappe **16.35.0**, instalado con Docker Compose a partir del ejemplo oficial de [frappe_docker](https://github.com/frappe/frappe_docker/blob/main/pwd.yml). Imagen nativa ARM64 para este Mac.

- [Abrir la librería](http://127.0.0.1:8088/desk/libreria-demo)
- [Ver catálogo y disponibilidad en tiempo real](http://127.0.0.1:8088/desk/query-report/Catalogo%20Libreria%20Demo)
- Usuario y contraseña en `ACCESO.md`.
- Empresa: **Libreria Aurora Demo**. Almacén: **Estanteria Demo - LAD**.
- Moneda: **COP**. Interfaz en español. Zona horaria: America/Bogota.

## Datos iniciales

Los títulos son conocidos, pero las ediciones, proveedores, clientes, precios y cantidades son ficticios. Los códigos DEMO no son ISBN. No se configuró facturación electrónica ni se enviaron mensajes a proveedores.

| Modalidad | Libro | Físicos | Reservados | Libres | Por recibir | Precio COP |
|---|---|---:|---:|---:|---:|---:|
| Solo por encargo | Pedro Páramo | 0 | 0 | 0 | 1 | 49.000 |
| Solo por encargo | Los detectives salvajes | 0 | 0 | 0 | 0 | 89.000 |
| Solo por encargo | La invención de Morel | 0 | 0 | 0 | 0 | 54.000 |
| Solo inventario | El principito | 8 | 2 | 6 | 0 | 35.000 |
| Solo inventario | Cien años de soledad | 5 | 0 | 5 | 0 | 69.000 |
| Solo inventario | La vorágine | 3 | 0 | 3 | 0 | 42.000 |
| Inventario y encargo | Rayuela | 2 | 2 | 0 | 3 | 75.000 |
| Inventario y encargo | Ficciones | 4 | 0 | 4 | 0 | 59.000 |
| Inventario y encargo | La casa de los espíritus | 1 | 0 | 1 | 0 | 65.000 |

Esta tabla es la foto inicial después de preparar los pedidos. El informe dentro de ERPNext consulta los datos actuales.

## Tres casos para explorar

1. **Solo por encargo:** [pedido de Ana](http://127.0.0.1:8088/desk/sales-order/SAL-ORD-2026-00001), 1 × Pedro Páramo. [Compra vinculada](http://127.0.0.1:8088/desk/purchase-order/PUR-ORD-2026-00001) por 1 ejemplar, pendiente de recepción.
2. **Desde inventario:** [pedido de Bruno](http://127.0.0.1:8088/desk/sales-order/SAL-ORD-2026-00002), 2 × El principito. Dos ejemplares reservados y seis libres. No necesita compra.
3. **Mixto:** [pedido de Carla](http://127.0.0.1:8088/desk/sales-order/SAL-ORD-2026-00003), 5 × Rayuela. Dos ejemplares físicos reservados y [compra vinculada](http://127.0.0.1:8088/desk/purchase-order/PUR-ORD-2026-00002) por los tres faltantes.

Los pedidos y compras están confirmados dentro de la demo. No se han recibido las compras, entregado los libros ni registrado facturas o pagos.

### Cómo continuar los ejemplos

- **Recibir un encargo:** abre su orden de compra → Crear → Recepción de compra. Revisa cantidades y almacén y confirma. Luego abre el pedido de venta y crea la entrega correspondiente.
- **Entregar existencias:** abre el pedido de Bruno → Crear → Nota de entrega. Comprueba las dos unidades y confirma.
- **Entrega parcial del mixto:** desde el pedido de Carla crea una entrega de **2** unidades; mantén las otras **3** pendientes hasta recibirlas del proveedor. También puedes esperar y entregar las cinco juntas.
- **Nuevo encargo:** crea el pedido del cliente, consulta el catálogo, reserva la parte disponible y genera la compra por la cantidad faltante. El botón de compra no debe interpretarse como un cálculo automático del faltante: revisa la cantidad antes de confirmar.

Las etiquetas de modalidad clasifican productos y documentan la política comercial; **no bloquean automáticamente ventas ni generan compras**. Los ejemplos usan reservas y órdenes nativas de ERPNext. No se instaló una automatización personalizada de abastecimiento. Las existencias negativas están desactivadas.

## Encender y detener

Docker/Colima debe estar iniciado. Puedes ejecutar `iniciar.command` o `detener.command` desde esta carpeta. También puedes usar:

```sh
cd erpnext
docker compose up -d
docker compose stop
```

Los datos persisten en volúmenes Docker propios del proyecto `libreria-erpnext`. Detener los contenedores no borra la librería. No uses `docker compose down -v` si quieres conservarla.

La aplicación escucha exclusivamente en `127.0.0.1:8088`; la base de datos y Redis no publican puertos al equipo. Esta es una instalación local de evaluación, basada en el ejemplo de demostración oficial.

## Reproducción y comprobación

El archivo `compose.upstream.yaml` conserva el ejemplo oficial usado. `compose.yaml` cambia el nombre del proyecto, puerto local, contraseñas y montaje de los scripts. Las contraseñas están en `.env`, excluido de Git.

Para una instalación nueva, ejecutar Compose, esperar a que termine `create-site` y cargar la demostración:

```sh
docker compose exec -T backend /home/frappe/frappe-bench/env/bin/python /opt/libreria/seed_demo.py
docker compose exec -T backend /home/frappe/frappe-bench/env/bin/python /opt/libreria/verify_demo.py
```

La carga evita duplicar libros, existencias iniciales y pedidos. No es un mecanismo para restaurar un estado anterior. La comprobación verifica la foto inicial: nueve libros, tres ventas, dos compras vinculadas, dos reservas y las cantidades del catálogo; dejará de coincidir si continúas los ejemplos.

Validación realizada: acceso mediante navegador, pantalla de librería, informe con nueve filas y sin errores JavaScript, reservas y vínculos de compra comprobados mediante las APIs de documentos de ERPNext. Resultado en `verification.log`. Capturas: `workspace.png` y `catalogo.png`.

## Precio diario del proveedor español e integración de comercio

La regla nueva se activa por artículo con **Precio importado diario**. Los campos
**PVP EUR**, **Importación EUR** e **Importación COP** son importes unitarios; los
costos de un envío deben repartirse entre los ejemplares antes de cargarlos.
No se agrega margen ni se toma el costo de compra como PVP.

```
EUR/COP = TRM COP/USD de la Superfinanciera × USD/EUR del BCE
Precio COP = techo((PVP EUR + importación EUR) × EUR/COP + importación COP)
```

El proceso `commerce-bridge` consulta diariamente desde las **12:15 de Bogotá**.
Usa la TRM certificada vigente para ese día y la última referencia del BCE
(hasta cinco días de antigüedad, para fines de semana y festivos). La TRM por sí
sola no convierte euros. Guarda las tasas en **Currency Exchange**, la observación
con fechas y fuentes en **Book Daily FX**, y el precio en **Item Price**, lista
**Ecommerce COP**. Los artículos locales no se recalculan salvo que se active
expresamente la regla diaria.

Si una fuente falla o devuelve valores inválidos, no escribe tasas parciales ni
precios cero. Reintenta cada 15 minutos. Puede usar la última observación durante
un día; después el artículo deja de tener precio autorizado para publicación.
Los pedidos confirmados conservan el precio de la compra. Cada ejecución diaria
es idempotente; repetirla no crea otra cotización para la misma fecha.

Para arrancar el puente, una vez disponibles los servicios de catálogo locales y
el archivo privado `.commerce.env`:

```sh
docker compose -f compose.yaml -f compose.commerce.yaml up -d commerce-bridge
```

La ejecución diaria vive dentro de Docker y requiere el equipo y Docker
encendidos. `restart: unless-stopped` reinicia el proceso cuando Docker vuelve.
Si se inicia después de las 12:15, carga la fecha actual en la siguiente pasada.
No recupera automáticamente los días en que el equipo estuvo apagado.

El puente crea borradores por ISBN, publica solo fichas completas y sincroniza
precio/disponibilidad con Medusa. Las compras crean pedidos y reservas en ERP;
el despacho crea la salida nativa, sin descontar dos veces. La cancelación previa
a la entrega libera la reserva. Las devoluciones posteriores a una entrega y
las órdenes de compra al proveedor requieren gestión explícita.

Los envíos de precio e inventario de Literaria y Filosófica pasan por el flujo
07 de n8n al incluir la librería en `ERP_INVENTORY_RELAY_STORES`. ERPNext conserva
el cálculo de precios y saldos y confirma el artículo después de recibir la
respuesta de Medusa. [Activación del flujo](../../docs/operacion.md#enviar-precios-e-inventario-de-erpnext-a-medusa-por-n8n).

Pruebas y evidencia: `../test/integracion/pool/README.md`.
Los artículos `E2E-*` y sus movimientos son datos de prueba conservados para auditoría.
