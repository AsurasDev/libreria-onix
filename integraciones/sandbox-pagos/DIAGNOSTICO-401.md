# Diagnóstico del reembolso HTTP 401

12 de octubre de 2026. Entorno Railway mercadopago-sandbox. No se modificó producción.

## Evidencias

- GET /users/me: HTTP 200, usuario 3758944946, site_id MCO, tag test_user, cuenta activa y ventas permitidas.
- GET /v1/payments/182770227635: HTTP 200, approved, collector_id 3758944946, importe 105356 COP, live_mode true.
- GET /v1/payments/182770227635/refunds: HTTP 200, lista vacía.
- POST /v1/payments/182770227635/refunds desde Payment Module de Medusa: HTTP 401, causa 7, Unauthorized use of live credentials.
- Misma operación directamente contra API, sin Medusa ni plugin, tras validar vendedor test_user y coincidencia collector_id: idéntico HTTP 401. Body amount 2000; Authorization Bearer y X-Idempotency-Key presentes. Request ID 414e7095-3b89-490e-b641-0c50a1911787. Clave idempotente fija para esta solicitud diagnóstica.

## Conclusión

El rechazo lo emite Mercado Pago y se reproduce sin el plugin. No es un error de autenticación del usuario de Medusa ni ausencia de envío. La credencial autentica y permite leer el pago, pero el endpoint de escritura de reembolsos rechaza su uso. No existe evidencia suficiente para decidir entre restricción del sandbox, habilitación específica o problema interno de clasificación de credenciales/pago. El dato live_mode true no acredita movimiento de dinero real cuando vendedor/comprador y tarjeta son de prueba.

La documentación actual de cuentas de prueba de Checkout Pro explica que el vendedor se crea automáticamente y su Access Token de pruebas comienza por APP_USR. Por ello, no se debe cambiar el token solo por su prefijo ni cambiar a una credencial de comercio real.

## Implementación

El plugin ya implementa refundPayment y POST /v1/payments/{id}/refunds. Medusa proporciona el ID del reembolso como X-Idempotency-Key. No se detectó un parámetro o endpoint adicional omitido que explique el 401. No se justifica migrar a Orders ni agregar un endpoint paralelo para corregir este rechazo.

Existe una necesidad distinta: reconciliar en Medusa devoluciones realizadas fuera de Medusa y contracargos, con consultas autoritativas y deduplicación. Actualmente los estados refunded y charged_back no completan compras, pero tampoco registran automáticamente la postventa.

## Consulta preparada para soporte (no enviada)

Producto: Checkout Pro Preferences, Colombia. Vendedor de prueba 3758944946. Pago de prueba 182770227635. GET /users/me, GET /v1/payments/{id} y GET /v1/payments/{id}/refunds devuelven 200. POST /v1/payments/{id}/refunds con amount 2000, Bearer del mismo vendedor y X-Idempotency-Key devuelve 401, cause.code 7, Unauthorized use of live credentials. Se reproduce directamente sin SDK/plugin. Request ID 414e7095-3b89-490e-b641-0c50a1911787.

Solicitamos confirmar si este endpoint soporta reembolsos para los vendedores de prueba APP_USR de Checkout Pro Preferences MCO y si requiere habilitación o credencial diferente. Si no lo soporta, indicar el procedimiento oficial de validación sin dinero real. No adjuntar Access Tokens ni claves secretas.

Referencia: https://www.mercadopago.com.co/developers/en/docs/checkout-pro-preferences/test-accounts?scope=prod

## Investigación adicional y comparación total/parcial

- Búsqueda en documentación de Checkout Pro Preferences, Orders, SDKs y repositorios oficiales: no se encontró una declaración pública explícita de que las devoluciones de Checkout Pro Preferences MCO estén prohibidas con usuarios de prueba.
- La documentación de Orders sí contempla pruebas de reembolso, pero no prueba soporte equivalente en Preferences.
- Devolución del importe completo (105356 COP) a través de Medusa: mismo 401/código 7; request_id 3fb5c5db-c6ea-4855-af97-b2af830e4d3a; cero registros de reembolso.
- Devolución total directa de otro pago de prueba, 182764611181, con body vacío {} según la documentación oficial: mismo 401/código 7; request_id ae266f99-78a7-47d4-9cfb-34ec4ace56b3. Guardia previa de test_user y collector_id aplicada.
- Por tanto, el rechazo también ocurre con el formato oficial de devolución total y no depende de enviar amount en lugar de un body vacío ni exclusivamente del pago más reciente.

Estado: reembolsos no operativos con las credenciales de prueba actuales. Soporte general en este flujo: sin confirmar. La causa interna exacta exige respuesta del proveedor; el texto público y las pruebas no permiten distinguir una restricción de producto de una falla o habilitación de la cuenta/aplicación.

Fuentes adicionales:
https://www.mercadopago.com.co/developers/en/docs/checkout-pro-preferences/additional-settings/refunds-and-cancellations
https://www.mercadopago.com.co/developers/en/docs/checkout-api-orders/payment-management/refunds-cancellations
