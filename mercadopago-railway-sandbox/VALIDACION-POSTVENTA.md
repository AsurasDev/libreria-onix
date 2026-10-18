# Validación de postventa — 12 de octubre de 2026

Entorno: Railway `mercadopago-sandbox`, cuentas colombianas de prueba. Producción no fue modificada.

Pedido: `order_01M4RKEDXZXEAPZESHN269BV06` (105.356 COP). Pago Mercado Pago: `182770227635`.

| Interacción ejecutada contra Mercado Pago desde Medusa | Resultado |
| --- | --- |
| Devolución parcial de 2.000 COP mediante Payment Module | Bloqueada: HTTP 401, `unauthorized`, causa 7, `Unauthorized use of live credentials` |
| Consistencia después de devolución fallida | Cero devoluciones antes/después en Medusa; pago capturado intacto |
| Consulta de devoluciones de Mercado Pago | HTTP 200, lista vacía: no hubo devolución |
| Consulta de estado | Mercado Pago `approved`; proveedor Medusa `captured` |
| Cancelar pago capturado | Rechazado correctamente: requiere devolución |
| Cancelar sesión sin pago | Sesión eliminada mediante Payment Module; preferencia expirada confirmada en API |
| Cambiar importe de sesión sin pago, 10.000 a 11.000 COP | Nueva preferencia con 11.000 COP y preferencia anterior expirada, confirmado en API; nueva sesión cancelada al terminar |
| Cambiar importe de pago capturado | Rechazado correctamente |
| Webhook sin firma, invocado en proveedor | Rechazado antes de consultar el pago |
| Evento no relacionado, invocado en proveedor | `not_supported` |

El token utilizado pertenece al vendedor de prueba; con él funcionan creación/consulta de preferencias, lectura de pagos y lectura de devoluciones. El error 401 ocurre al crear la devolución. No se ha establecido una solución ni atribuido el error definitivamente a una restricción general del sandbox. No se intentaron devoluciones con una cuenta real.

Además, las 20 pruebas automatizadas del plugin pasaron. Esas pruebas usan respuestas simuladas y cubren, entre otros, idempotencia de devoluciones, pagos rechazados/pendientes, firmas y vinculación del importe/vendedor/sesión. No sustituyen la devolución integrada que sigue bloqueada.

Pendientes: devolución parcial efectiva, devolución total y repetición idempotente tras una devolución exitosa; validación integrada de rechazo/pendiente; reconciliación automática en Medusa de devoluciones hechas desde el panel y contracargos. Actualmente el proveedor devuelve `not_supported` para pagos `refunded`/`charged_back`, evitando completar otra compra pero sin reconciliar la postventa.

Scripts reproducibles guardados en `backend/scripts/validate-interactions.ts` y `backend/scripts/validate-more-interactions.ts`. El primero intenta una devolución nueva: no se debe repetir indiscriminadamente si cambia la respuesta del proveedor.

Referencia oficial: https://www.mercadopago.com.co/developers/en/reference/online-payments/checkout-pro-preferences/create-refund/post
