# Inventario local: casos pendientes de integración

Estado: **sin ejecutar contra servicios reales**. No es evidencia de aprobación. Ejecutar con datos controlados fuera de producción cuando se recupere Docker y haya espacio suficiente para el recorrido `full`.

| Caso | Acción | Resultado obligatorio |
|---|---|---|
| Permisos | Usuario sin rol intenta revisar/aplicar | Rechazo sin stock, precio o estado modificado |
| Integridad | Cambiar archivo/bodega/stock después de revisar | Exige revisión nueva, ninguna fila aplicada |
| Repetición | Dos aplicaciones simultáneas del mismo documento | Una conciliación ERP; repetir devuelve su identidad |
| Rollback | Segunda fila falla durante conciliación/precio | Ninguna aplicación parcial del documento |
| Ausentes | Aplicar archivo que omite un libro existente | Conserva su stock y precio local |
| COP | Cargar precio local y cambiar luego tasa EUR | Precio local permanece igual; Celesa usa su política independiente |
| Identidad | Activar local sobre libro Celesa publicado | Un producto, dos variantes e inventarios distintos |
| Primera publicación | Crear local cuando Celesa no tiene precio/disponibilidad | Revalida fuentes; publica solo con metadatos completos y precio local válido |
| Fuentes incompletas | Local con stock y metadatos obligatorios incompletos | No publica ni omite aprobación editorial |
| Última unidad | Dos reservas simultáneas por una unidad local | Solo una reserva válida; ninguna sobreventa |
| Snapshot/reserva | Reducir stock mientras se reserva la última unidad | Orden serial válido o rechazo; nunca saldo comprometido superior al físico |
| Alta simultánea | Dos snapshots del ISBN local aún inexistente | Un inventario, nivel y variante; reintento converge sin duplicar |
| Agotamiento | Local cero, Celesa disponible | Principal Celesa; local agotado, sin sustituir una elección ya añadida a bolsa |
| Ambos agotados | Local cero y Celesa no disponible | Retirada/disponibilidad coherente; no conserva backorder indebido |
| Reposición | Nuevo saldo local después de retirada | Revalida fuentes y restaura el mismo producto, sin duplicados |
| Despacho | Entrega parcial y varias reservas del mismo inventario | Reduce stock y libera reservas en orden nativo sin bloqueo indebido |
| Cancelación | Cancela antes del despacho | Libera reserva, conserva stock físico y precio elegido |
| Compensación | Fuerza fallo posterior al ajuste de despacho | Compensa saldo/reserva sin inventar unidades |
| Snapshot atrasado | Entrega en Medusa entre lectura ERP y escritura de snapshot | No repone unidades entregadas; rechaza/reconcilia explícitamente el snapshot atrasado |
| Compra mixta | Local y Celesa del mismo ISBN en una bolsa | Mantiene dos líneas/variantes, precios y plazos independientes |
| ERP | Propaga compra mixta de prueba | Reserva local en bodega propia; no reserva ni descuenta stock local por Celesa |
| Destino | Sin ciudad, Bogotá y otra ciudad colombiana | Ambos plazos antes del destino; luego 1/5 días hábiles locales, Celesa 15 |
| Calendario | Pedido viernes y feriado configurado | Fecha ERP excluye fin de semana y feriado |
| Visual | Escritorio/móvil, selector, agotado y error | Precio y referencia EUR corresponden a variante, controles accesibles y sin cantidades cero |

El caso de snapshot atrasado es crítico y todavía no está resuelto/certificado por la implementación actual. El trigger de reservas por sí solo no prueba que la proyección ERP → Medusa reconozca entregas aún no reflejadas en ERP. No habilitar inventario local hasta cerrar esa frontera, las pruebas y el despliegue verificado.
