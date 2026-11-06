# Mercado Pago en producción — 12 de octubre de 2026

Plugin 0.1.3, Checkout Pro por Preferences, compras individuales COP. Railway proyecto libreria-medusa, entorno production.

- Backend desplegado: 7f9cab1d-6ede-43e4-b297-c4568789d29d, SUCCESS.
- Storefront desplegado: e58a2fde-5df1-4c12-b65f-1d8ad451dc48, SUCCESS.
- Versiones anteriores para reversión: backend fd2f3450-cf31-482d-be87-d7b928bf86e9, storefront cfe3c093-0139-4aec-acb2-552591792544. Para revertir el proveedor, restaurar también los proveedores de la región (antes pago manual) y desactivar MERCADOPAGO_ENABLED. No basta revertir imágenes.
- Cuenta real MCO 166902495 validada con GET /users/me. Secrets configurados solo en Railway y archivos privados fuera del repositorio.
- Webhook productivo guardado y comprobado tras recargar: https://backend-production-c60ba.up.railway.app/hooks/mercadopago; evento payment legacy.
- Retorno: https://www.literaria.com.co/co/checkout/mercadopago.
- Región reg_01M082YKRN3X3M7KXAVE224PR7: pp_mercadopago_mercadopago habilitado y verificado mediante Store API.
- Webhook sin firma: HTTP 400 en producción.
- Verificación local previa: 113 pruebas unitarias del backend, compilación backend/admin y storefront completadas.
- Retorno refresca cachés de pedidos/cuenta/bolsa y recarga la confirmación.

## Validación financiera pendiente

Se creó una bolsa especial de validación por 1000 COP, sin envío ni afectación de inventario de libros, asociada al único cliente existente con el nombre Eduar Ramos. No se ejecutó un cobro.

Cart: cart_01M4S1YFTY6GWD6EHS4WGNJ6MW.
Payment session: payses_01M4S1YFZKNKJASJ7M96X4HKZW.
Preference: 166902495-9cd1441e-4ec6-4bb0-86f9-2ffe2eb0059a.

La validación completa requiere que el comprador pague con medio real, confirme el pedido resultante y luego se tramite una devolución desde Medusa. No se ha confirmado que el reembolso en producción resuelva el HTTP 401 visto con usuarios de prueba. La preferencia dura 60 minutos.

Reembolsos externos y contracargos requieren conciliación manual. Infraestructura heredada: event bus local con una instancia; locking Redis. Evaluar bus persistente antes de escalar réplicas. No introducir réplicas adicionales sin revisión de procesos de pago.
