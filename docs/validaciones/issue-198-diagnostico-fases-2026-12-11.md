# Issue198: diagnóstico de la espera de publicación

El lote de Abada ya está aplicado; no debe importarse otra vez. #209 conservó el avance entre procesos, pero el worker quedó en384/5.841 esperando el snapshot del ISBN9788417301484. El corte productivo21:34:47 Bogotá del11 de diciembre muestra208 Abada published/ready de460 completed. Los tres casos originales9791387521493/9791387521165/9791387521455 siguen pendientes.

## Evidencia anterior al cambio

`POST /admin/erpnext/snapshot response_headers` vence a40s y el proceso nuevo reanuda384. También hubo GET/admin/orders40s. El producto del ISBN bloqueante ya existe publicado; no puede suponerse que el timeout haya rechazado la escritura. Diez lecturas de su lock21:24 registraron TTL113→95s; no se borró. Las fuentes del mismo ISBN se leyeron completas en3,87s a21:25. El proceso Node registró4,95CPU s/4s de reloj y PostgreSQL diez conexiones idle en la muestra21:22.

Tres ISBN anteriores9788415289517/9788415289739/9788416160075 pasaron de ready a draft/awaiting_sources después de fetch failed. Sus fuentes posteriores sí están completas. El error genérico no identifica cuál fuente falló. No se atribuye todavía la CPU ni todos los timeouts a una función, un lock o una fuente. Evidencia privada de lectura en `.local-quality/abada-20261211/publication-completion-20261211/` del checkout principal.

## Diagnóstico añadido

Las operaciones existentes emiten `commerce_phase` con fase, estado, duración y un identificador aleatorio que correlaciona snapshot y reconciliación. Se registran búsqueda/escritura de inventario y nivel, espera del workflow y política de variante; dentro del lock, ejecución, placeholder y consultas independientes a Akeneo y Directus. Un evento pending a10s permite identificar la operación aún en curso. El temporizador se limpia y no mantiene vivo el proceso.

Una fase snapshot.reconcile pendiente sin inicio de reconcile.execute señala espera anterior a la ejecución dentro del workflow; una fuente pendiente o fallida señala la consulta específica. Si ambas fuentes completan y execute sigue pendiente, el bloqueo está después de ellas. El diagnóstico no decide por sí mismo la corrección del comportamiento.

Los eventos no contienen mensajes de excepciones, URLs, consultas, cuerpos, precios, cabeceras ni credenciales. Solo se admiten tipos de error conocidos y códigos de transporte con formato acotado. Una falla del destino de logs conserva el resultado o la excepción original. No se añaden reintentos, cancelación, nuevos escritores, cambios de stock/precios ni reglas de publicación.

## Validación

`make verify-quick BASE=origin/develop`: salida0, lint/tipos y unitarias seleccionadas, incluidas381 de Medusa. Ocho casos específicos del helper verifican correlación, resultado original, una sola ejecución, pendiente/limpieza, propagación del mismo error, redacción y falla de logs. Las pruebas existentes conservan publicación, identidades, precios y disponibilidad; se verifica también la correlación del workflow. Las dependencias reutilizadas tienen lockfile idéntico; el modo warn del autoinstalador pnpm evita purgar la instalación compartida por cambiar la ruta del workspace. No omite lint, tipos, pruebas ni cobertura.

Gate antes de PR pendiente. El plan de la base selecciona ERPNext, Medusa, Filosófica y Literaria, dos contratos Pact y seis casos reales de ERP/canales e inventario local. La corrección causal y la verificación productiva de los tres casos originales permanecen pendientes; este diagnóstico no cierra #198.
