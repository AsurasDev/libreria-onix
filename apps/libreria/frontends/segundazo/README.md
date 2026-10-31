# Segundazo Libros · frontend independiente

Esta aplicación tiene sus propias rutas, componentes, estilos, recursos, pruebas y Dockerfile. Su código se encuentra íntegramente en esta carpeta; no importa páginas ni componentes desde los otros frontends. La identidad segundazo-libros está fijada en el código y no depende de cambiar una variable para convertirla en otra tienda.

Reutiliza el backend Medusa y los servicios de apps/inventario/PIM. Configurar su propia clave publicable y canal de venta, además de las URLs públicas, antes de construir. Los secretos administrativos no pertenecen al frontend.

Desde libreria-medusa: `npm run segundazo:dev`. Puerto local: 8001.

Las carpetas src/app, src/modules y src/styles son propias de esta tienda. Algunos nombres internos heredados, como modules/literaria, forman parte de su copia inicial y pueden modificarse sin afectar a las otras aplicaciones.

Para comprobar las pruebas: `node --test tests/*.test.mjs` desde esta carpeta. Para producción usar su Dockerfile desde el contexto libreria-medusa.
