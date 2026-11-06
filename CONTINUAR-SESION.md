# Estado del proyecto y continuación de sesión

Fecha del resumen: 29 de octubre de 2026.

Este resumen se basa en el código y la documentación local. En la sesión de elaboración no se comprobaron los servicios en producción ni se ejecutaron pruebas.

## Ubicación y estado del trabajo

Repositorio principal: `/Users/asuras/Documents/ChatGPT/BooksStores/projects/libreria-onix`.

Rama al preparar el resumen: `codex/quality-gate`.

El proyecto Librería ONIX integra catálogo bibliográfico, inventario, precios y venta de libros para Literaria, Filosófica y Segundazo Libros. Es un monorepo con Directus, Akeneo, n8n, Medusa, tres frontends, ERPNext, proveedor Mercado Pago, enriquecimiento editorial y herramientas de calidad.

Hay numerosos cambios locales sin commit y archivos nuevos. Conservarlos y revisarlos antes de modificar, limpiar o desplegar. El código local no coincide necesariamente con lo publicado.

## Lo implementado

- **Catálogo:** Directus administra la bibliografía ONIX; Akeneo los datos comerciales; Medusa recibe el catálogo. n8n y `onix-sync` coordinan la sincronización.
- **Inventario y precios:** ERPNext administra existencias, ofertas Celesa, costos de importación y precios COP. Medusa recibe el precio calculado, sin convertirlo nuevamente.
- **Enriquecimiento editorial:** extractores para Anagrama, Libros del Asteroide, Periférica, Acantilado, Impedimenta y Seix Barral, con historial, reintentos y controles de publicación.
- **Tiendas:** Literaria, Filosófica y Segundazo comparten servicios internos y tienen canales y claves propios. Filosófica y Segundazo fueron activadas en producción el 20 de octubre; sus catálogos iniciales estaban vacíos.
- **Usados:** Segundazo identifica cada ejemplar mediante SKU propio, condición, fotografías, precio y una única unidad física.
- **Compra:** hay implementación de bolsa, cuentas, Google, Mercado Pago, pedidos e integración ERP. La documentación distingue las pruebas locales de los cobros y consentimientos externos aún pendientes.
- **Observabilidad y calidad:** métricas, Grafana, comprobaciones sintéticas y suite con servicios reales, pruebas de navegador, comparación visual y rendimiento.

El corte editorial del 22 de octubre registró 1.605 libros publicados entre Periférica, Acantilado, Impedimenta y Seix Barral, y 367 incidencias pendientes. No es un conteo actualizado.

## Trabajo reciente: inventario local

Está preparado en el código, **sin desplegar**:

- CSV `isbn,cantidad,precio_cop`, con revisión previa y conciliación nativa en ERPNext.
- Cantidades como saldos absolutos, controles de repetición y conservación de libros omitidos del archivo.
- Variantes local y Celesa del mismo libro, con precios y existencias independientes.
- Selección de origen en la tienda y conservación de variante/precio en la bolsa.
- Plazos previstos: local Bogotá 1 día hábil, otras ciudades 5; Celesa 15.
- Pruebas unitarias y comprobaciones TypeScript documentadas como aprobadas.

**Bloqueo crítico:** un snapshot ERP atrasado podría reponer en Medusa unidades ya despachadas. Esta frontera no está resuelta o certificada. No habilitar inventario local con existencias reales hasta cerrarla.

## Pendientes, por prioridad

1. **Recuperar el entorno Docker local.** La última comprobación documentada, del 26 de octubre, no encontró el socket disponible. La guía recomienda 25 GB libres y 12 GB de memoria para el recorrido completo.
2. **Completar inventario local:** resolver snapshots atrasados y probar integración ERPNext → Medusa → tienda, última unidad, reservas simultáneas, rollback, repetición, cancelación, despacho y compra mixta.
3. **Revisar visualmente y ejecutar `make qa-full` sobre las fuentes actuales.** La aprobación histórica del 16 de octubre no valida los cambios posteriores.
4. **Verificar la publicación de los frontends independientes.** Las tres aplicaciones están separadas en el código; el último registro indica que sus despliegues del 21 de octubre fueron bloqueados por una incidencia de Railway. No consta en la documentación revisada una publicación posterior completada.
5. **Reparar el puente automático de catálogo:** se documentaron detenciones cerca de los primeros 137 artículos, errores de bloqueo y propagación lenta. La recuperación manual publicó fichas válidas, pero no certificó reparado el proceso automático.
6. **Resolver las incidencias editoriales** y revisar los ajustes locales pendientes de despliegue.
7. **Completar la validación funcional de compra en los dominios de las tiendas**, incluidos pagos externos y Google, según el alcance que se autorice.
8. **Investigar rendimiento:** hay latencia variable en fichas y respuestas grandes de búsqueda. Existen mediciones, pero no una causa confirmada ni optimizaciones productivas verificadas.
9. **Cerrar entrega y calidad:** revisar cambios, guardar commits, ejecutar el gate exigido y verificar la configuración remota de `quality-gate` antes de abrir un PR.

## Archivos clave para retomar

- [AGENTS.md](AGENTS.md): requisitos de validación y creación de PR.
- [Inventario local](docs/inventario-local.md): alcance y restricciones del trabajo actual.
- [Casos de integración pendientes](docs/validaciones/inventario-local-casos-integracion.md): casos pendientes y riesgo de snapshots atrasados.
- [Frontends independientes](apps/libreria/FRONTENDS.md): separación de tiendas y publicación pendiente.
- [Informe de rendimiento y carga editorial](docs/validaciones/informe-rendimiento-carga-editoriales-2026-10-20.md): diagnóstico del puente, cifras editoriales y rendimiento.
- [Guía de calidad](test/quality/README.md): ejecución de la suite y gate.
- [Filosófica](filosofica/README.md) y [Segundazo](segundazo/README.md): identidad, operación y activación de las tiendas.

## Primer objetivo de la próxima sesión

Conservar los cambios existentes, comprobar Docker y cerrar el riesgo de snapshots atrasados; después ejecutar la integración completa de inventario local antes de preparar su despliegue.

Actualizar este documento al cerrar la siguiente sesión con los cambios realizados, verificaciones ejecutadas y pendientes restantes.
