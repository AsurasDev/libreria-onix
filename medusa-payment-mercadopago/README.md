# Mercado Pago para Medusa v2, Colombia

Proyecto del monorepo `libreria-onix`: proveedor de Checkout Pro mediante Preferences API para Medusa 2.15.3. Moneda COP. No incluye un motor de suscripciones: la API de Suscripciones y la creación de pedidos recurrentes son una integración adicional.

## Desarrollo e instalación

Node >=20. `npm install`, `npm test`, `npm pack`. Registra el paquete como proveedor del módulo `@medusajs/medusa/payment`, con identificador `mercadopago`, y activa `pp_mercadopago_mercadopago` en la región Colombia.

```ts
{
  resolve: "@medusajs/medusa/payment",
  options: { providers: [{
    resolve: "@literaria/medusa-payment-mercadopago",
    id: "mercadopago",
    options: {
      accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN,
      webhookSecret: process.env.MERCADOPAGO_WEBHOOK_SECRET,
      bindingSecret: process.env.MERCADOPAGO_BINDING_SECRET,
      mode: "test",
      notificationUrl: "https://backend.example/hooks/mercadopago",
      returnUrl: "https://store.example/co/checkout/mercadopago",
    },
  }] },
}
```

El backend de Literaria incluye `/hooks/mercadopago`: comprueba también el importe actual y la pertenencia del proveedor antes de ejecutar los flujos de Medusa. Si usas el paquete en otra tienda, implementa las mismas comprobaciones. Configura esta ruta en Mercado Pago, en lugar del listener genérico de Medusa.

## Prueba real sin dinero

1. En Developers crea una aplicación Checkout Pro y cuentas vendedor y comprador de prueba, ambas de Colombia.
2. Usa el Access Token de la cuenta vendedora de prueba. No deduzcas el entorno por el prefijo: un vendedor de prueba puede usar credenciales APP_USR.
3. Configura `mode: "test"`. Antes de crear preferencias, el proveedor consulta `/users/me` y exige `tags` con `test_user` y `site_id=MCO`. Checkout Pro puede devolver `live_mode=true` incluso para pagos simulados entre cuentas de prueba; el entorno se verifica con la cuenta vendedora, no únicamente con ese campo. Producción exige además `live_mode=true`.
4. Configura las notificaciones de pagos y copia el secreto del webhook. Genera un secreto de binding independiente de al menos 32 caracteres; mantenlo estable mientras existan pagos pendientes.
5. Configura URLs HTTPS públicas para retorno y notificaciones. Para desarrollo local, usa un túnel HTTPS hacia el servidor de prueba.
6. Compra en incógnito con el comprador de prueba y las tarjetas oficiales de prueba. Verifica aprobado, rechazado y pendiente; retorno, webhook y reembolso. No uses tarjetas reales.
7. `npm test` simula la API de forma determinista. Estos resultados no demuestran una transacción sandbox de Mercado Pago.

## Comportamiento y límites

El total de Medusa está en pesos, no centavos. Incluye envío, descuentos e impuestos y se representa como un ítem agregado de pedido. Los metadatos firmados vinculan sesión, importe, moneda, comercio y entorno. El retorno del navegador no autoriza pagos. El proveedor consulta el estado actual de Mercado Pago para autorizar y capturar. Cada reembolso usa el identificador de operación de Medusa como clave de idempotencia. Las preferencias vencen en 60 minutos por defecto.

Un pago pendiente no crea un pedido ni reserva inventario: Medusa comprueba disponibilidad al completar el carrito. Si un pago llega después de agotarse el libro, requiere revisión y reembolso; no despaches sin pedido confirmado. Los reembolsos iniciados fuera de Medusa y los contracargos requieren conciliación operativa.

Producción exige `mode: "production"`, vendedor colombiano real y secretos de la aplicación correspondiente. No actives cobros reales antes de verificar el flujo completo en prueba.

## Documentación oficial consultada (2026-10-11)

- https://www.mercadopago.com.co/developers/es/docs/checkout-pro-preferences/create-payment-preference
- https://www.mercadopago.com.co/developers/es/docs/checkout-pro-preferences/payment-notifications
- https://www.mercadopago.com.co/developers/es/docs/checkout-pro-preferences/integration-test
- https://www.mercadopago.com.co/developers/es/docs/checkout-pro-preferences/integration-test/test-purchases
- https://docs.medusajs.com/resources/references/payment/provider
- https://docs.medusajs.com/resources/commerce-modules/payment/webhook-events

Preferences sigue documentado; no mezclar sus endpoints con Orders API.

### Verificación con Mercado Pago (12 de octubre de 2026)

Se creó una preferencia mediante el proveedor instalado en Medusa, se aprobó un pago simulado de 10.000 COP con comprador/vendedor colombianos y tarjeta Visa oficial, y se procesó una notificación firmada del panel para el ID del pago. Medusa creó un único pedido y registró el pago capturado; el retorno autenticado abrió la confirmación y vació la bolsa. La API devolvió `live_mode=true` para ese pago de cuentas `test_user`.

La prueba de reembolso parcial de 2.000 COP fue rechazada por Mercado Pago con HTTP 401 (`Unauthorized use of live credentials`) usando la credencial de prueba generada por el panel. No se registró un reembolso en Medusa. El reembolso parcial está cubierto por la prueba de integración con API simulada; su validación contra Mercado Pago queda pendiente hasta disponer de credenciales habilitadas para ese endpoint.
