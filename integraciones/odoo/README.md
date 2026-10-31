# Odoo Community local · Librería de demostración

**Ampliación:** también hay dos libros con proveedores COP/EUR, compras recibidas y costos de importación aplicados. Consulta [la comparación de importaciones](../COMPARACION-IMPORTACIONES.md). La tabla siguiente conserva la foto de los nueve libros iniciales.

Odoo Community **19.0**, con PostgreSQL 16 y Docker Compose, instalado junto a ERPNext para comparar los mismos casos. Imagen oficial ARM64 fijada por digest en `compose.yaml`.

- [Abrir Odoo](http://127.0.0.1:8069)
- [Catálogo de Librería Demo](http://127.0.0.1:8069/odoo/action-479)
- Credenciales en `ACCESO.md` (usuario `admin`).
- Empresa **Libreria Aurora Demo**, moneda **COP**, idioma **español de Colombia**, zona **America/Bogota**.
- Módulos: Ventas, Compras, Inventario y una extensión local **Librería Demo** para campos bibliográficos, catálogo y acceso a los ejemplos.

## Datos comparables con ERPNext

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

Son las cantidades iniciales de la comparación, no una sincronización con posteriores cambios en ERPNext. El catálogo de Odoo consulta las cantidades actuales. Las ediciones, cantidades, precios, clientes y proveedor son ficticios. Los códigos DEMO no son ISBN.

## Casos para probar

En **Librería Demo → Pedidos de ejemplo**:

1. **S00001 · Ana Encargos Demo:** 1 × Pedro Páramo; compra **P00001**, pendiente de recepción. El pedido activó la ruta nativa **MTO + Comprar**.
2. **S00002 · Bruno Inventario Demo:** 2 × El principito; dos unidades reservadas y seis libres. Sin compra.
3. **S00003 · Carla Mixto Demo:** 5 × Rayuela; dos unidades físicas reservadas y compra **P00002** por los tres faltantes, vinculada al movimiento de entrega del pedido.

Las dos compras están confirmadas dentro de la demo, sin recibir. No se validaron entregas, facturas o pagos, ni se enviaron correos.

### Recibir y entregar

- Abre **Compras de los encargos → P00001/P00002 → Recepción**, comprueba las cantidades y valida únicamente cuando quieras simular la llegada.
- Abre el pedido de cliente y su botón **Entrega** para despachar.
- En el caso mixto puedes entregar dos unidades primero y conservar un pedido pendiente de tres, o esperar a tener las cinco.
- El catálogo diferencia las unidades físicas de las libres: las reservas siguen en el almacén, pero están comprometidas con un cliente.

### Nuevos pedidos y alcance de las modalidades

- **Solo por encargo:** los tres productos tienen MTO + Comprar y proveedor. Al confirmar un nuevo pedido se prepara el abastecimiento; revisa y confirma la compra.
- **Solo inventario:** los ejemplos se sirven desde las existencias, sin regla automática de compra.
- **Inventario y encargo:** usa el inventario primero y revisa cuánto falta antes de crear la compra. El ejemplo mixto ya contiene esa compra; no se instaló un automatismo que calcule y compre faltantes en pedidos futuros.

La etiqueta de modalidad es descriptiva, no una prohibición de operaciones. Se conserva el comportamiento estándar de Odoo: no se añadió una restricción personalizada contra ventas sin existencias ni contra validaciones que produzcan inventario negativo. No está configurada la facturación electrónica colombiana. Esta instalación está destinada a evaluación local.

## Iniciar y detener

Con Docker/Colima iniciado, ejecuta `iniciar.command` o `detener.command` desde esta carpeta, o:

```sh
cd odoo-local
docker compose up -d
docker compose stop
```

Los volúmenes `libreria-odoo_db-data` y `libreria-odoo_odoo-data` mantienen la base y los archivos. No uses `down -v` si quieres conservarlos. Solo se publica `127.0.0.1:8069`; PostgreSQL no expone un puerto al Mac. ERPNext continúa en `127.0.0.1:8088`.

## Reproducción técnica

Las credenciales están en `.env` y `config/odoo.conf`, excluidas de Git. Con los archivos y credenciales locales presentes, sobre una base nueva:

```sh
docker compose up -d db
docker compose run --rm web odoo -d libreria_demo -i base --without-demo=all --stop-after-init
docker compose run --rm -T web odoo shell -d libreria_demo --no-http < scripts/configure_base.py
docker compose run --rm web odoo -d libreria_demo -i bookstore_demo --without-demo=all --load-language=es_CO --stop-after-init
docker compose run --rm -T web odoo shell -d libreria_demo --no-http < scripts/seed_demo.py
docker compose run --rm -T web odoo shell -d libreria_demo --no-http < scripts/verify_demo.py
docker compose up -d web
```

La carga usa identificadores externos y un marcador de inventario inicial para evitar duplicados. No restaura operaciones que hayas realizado después. La verificación comprueba la foto inicial: nueve productos, tres ventas, dos compras, cantidades, reservas, moneda y vínculos entre recepción y entrega; sus expectativas dejan de ser válidas si modificas la demo.

La extensión local añade campos y vistas usando los permisos estándar de Odoo. No modifica el código de Odoo ni sustituye sus movimientos de inventario. Resultado de comprobación: `verification.log`; captura del catálogo: `catalogo.png`.

Se verificaron el inicio de sesión, las nueve filas del catálogo, los tres pedidos, las dos compras y la pestaña Librería del producto mixto mediante navegador, sin errores JavaScript. Se repitió la carga para comprobar que no duplica datos; las cantidades y relaciones siguieron siendo correctas.
