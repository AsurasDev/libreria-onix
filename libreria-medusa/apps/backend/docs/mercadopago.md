# Mercado Pago Checkout Pro en Literaria

## Paquete independiente

Fuente: `../medusa-payment-mercadopago` respecto del repositorio de la tienda. El backend consume una versión empaquetada en `vendor/`, incluida en el contexto Docker. Esto evita depender de un repositorio hermano o de publicar credenciales durante el despliegue.

El proveedor está instalado, pero se registra únicamente cuando `MERCADOPAGO_ENABLED=true`. El entorno predeterminado es `test`. No se modifican regiones existentes durante un reinicio.

## Configuración de prueba

En `.env` local del backend, configura las variables de `.env.template`: token de vendedor de prueba colombiano, secreto de webhook, secreto de binding aleatorio independiente de al menos 32 caracteres, modo `test` y URLs HTTPS.

- Notificación: `https://TU_BACKEND/hooks/mercadopago`
- Retorno: `https://TU_TIENDA/co/checkout/mercadopago`

Mercado Pago requiere autenticación y puede solicitar verificación de la cuenta antes de crear la aplicación. No uses el token productivo del vendedor real en modo prueba. El proveedor verifica la cuenta mediante `/users/me` y no permite crear preferencias con una cuenta del entorno equivocado.

Después de configurar, activa el proveedor en la región Colombia desde Admin o ejecuta `npx medusa exec ./src/migration-scripts/enable-mercadopago.ts`. El script reemplaza pago manual en esa región y conserva los demás ajustes. No lo ejecutes con credenciales productivas hasta terminar las pruebas.

## Verificación

- Plugin: `npm test` en su repositorio (API simulada, sin cobros).
- Backend: `npm run test:unit`.
- Integración con PostgreSQL local: `DB_USERNAME=TU_USUARIO DB_HOST=localhost npm run test:integration:http -- integration-tests/http/mercadopago.spec.ts`. La prueba crea y elimina la base aislada `medusa_mp_integration`; no apunta a la base de la tienda. Usa el paquete instalado y los flujos reales de Medusa con HTTP de Mercado Pago simulado.
- Prueba del proveedor: crea vendedor/comprador de prueba de Colombia, compra desde la tienda con tarjeta de prueba en incógnito y verifica el webhook firmado, un único pedido, estado capturado y reembolso. Pendiente no debe producir un pedido.

Los tests simulados no sustituyen una transacción real en el entorno de pruebas. Los medios de pago distintos de tarjeta pueden tener restricciones de simulación según Mercado Pago.

## Operación

La página de retorno consulta únicamente sesiones de la cuenta autenticada. No confía en `status`, `payment_id` ni otros parámetros de retorno de Mercado Pago. Si el pedido existe, limpia la bolsa correspondiente y abre la confirmación.

Las preferencias vencen tras 60 minutos. El paso de pago regenera una sesión vencida. Un pago pendiente no reserva stock; revisa los pagos cobrados sin pedido por falta de inventario y reembólsalos. Contracargos y reembolsos externos se concilian manualmente. No se implementan suscripciones en este proveedor de checkout: requieren un flujo específico de renovaciones y pedidos.

Para actualizar el plugin: ejecuta tests y `npm pack --pack-destination ../libreria-medusa/apps/backend/vendor`, actualiza ambos manifiestos del backend al archivo nuevo y actualiza los lockfiles de npm y pnpm. Nunca copies `.env` al paquete.

## Resultado de pruebas con el proveedor (12 de octubre de 2026)

Paquete 0.1.3. Pago simulado aprobado de 10.000 COP con cuentas colombianas, tarjeta oficial y API real de Mercado Pago. Notificación firmada reenviada desde el panel: un pedido y pago capturado; duplicados sin órdenes adicionales. La tienda abrió la confirmación y vació la bolsa. Se corrigió la compatibilidad con pagos de cuentas de prueba que devuelven `live_mode=true`; el modo continúa protegido por la verificación de `test_user` en la cuenta vendedora.

El reembolso parcial contra la API de Mercado Pago devolvió HTTP 401 (`Unauthorized use of live credentials`) con estas credenciales de prueba. Está verificado con API simulada, pero no fue confirmado por el proveedor; no se creó un reembolso en Medusa. El entorno aislado está en `/tmp/medusa-mp-sandbox`, con base `medusa_mp_sandbox`; sus secretos están fuera del repositorio. La URL de notificaciones es temporal y debe actualizarse al reiniciar la conexión HTTPS.
