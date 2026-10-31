import { HttpTypes } from "@medusajs/types"
import { Text } from "@modules/common/components/ui"

type OrderDetailsProps = {
  order: HttpTypes.StoreOrder
  showStatus?: boolean
}

const OrderDetails = ({ order, showStatus }: OrderDetailsProps) => {
  const formatStatus = (str: string) => {
    return ({ not_fulfilled: "Sin preparar", partially_fulfilled: "Preparado parcialmente", fulfilled: "Preparado", partially_shipped: "Enviado parcialmente", shipped: "Enviado", partially_delivered: "Entregado parcialmente", delivered: "Entregado", canceled: "Cancelado", not_paid: "Pendiente de pago", awaiting: "En espera", captured: "Pagado", partially_captured: "Pagado parcialmente", authorized: "Autorizado", partially_authorized: "Autorizado parcialmente", refunded: "Reembolsado", partially_refunded: "Reembolsado parcialmente", requires_action: "Requiere acción", pending: "Pendiente", completed: "Completado" } as Record<string,string>)[str] ?? "En proceso"
  }

  return (
    <div>
      <Text>
        Enviamos la confirmación del pedido a{" "}
        <span
          className="text-ui-fg-medium-plus font-semibold"
          data-testid="order-email"
        >
          {order.email}
        </span>
        .
      </Text>
      <Text className="mt-2">
        Fecha del pedido:{" "}
        <span data-testid="order-date">
          {new Date(order.created_at).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}
        </span>
      </Text>
      <Text className="mt-2 text-ui-fg-interactive">
        Número de pedido: <span data-testid="order-id">{order.display_id}</span>
      </Text>

      <div className="flex items-center text-compact-small gap-x-4 mt-4">
        {showStatus && (
          <>
            <Text>
              Estado del pedido:{" "}
              <span className="text-ui-fg-subtle " data-testid="order-status">
                {formatStatus(order.fulfillment_status)}
              </span>
            </Text>
            <Text>
              Estado del pago:{" "}
              <span
                className="text-ui-fg-subtle "
                sata-testid="order-payment-status"
              >
                {formatStatus(order.payment_status)}
              </span>
            </Text>
          </>
        )}
      </div>
    </div>
  )
}

export default OrderDetails
