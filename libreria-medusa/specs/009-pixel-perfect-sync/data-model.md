# Data Model: 009 — Pixel-Perfect Sync

No hay nuevas entidades de datos. Todas las pantallas consumen APIs Medusa existentes.

## Entidades consumidas

### OrderConfirmedView
```ts
// Datos disponibles en retrieveOrder(id)
order.id               // string — ID interno
order.display_id       // number — "LIT-XXXX" o display
order.email            // string — correo del cliente
order.items            // OrderItem[] — líneas del pedido
order.total            // number — total en centavos
order.shipping_address // Address — dirección de envío
```

### AccountLayout / AccountOverview
```ts
// Datos disponibles en retrieveCustomer()
customer.first_name    // string
customer.last_name     // string
customer.email         // string
customer.created_at    // Date

// Datos disponibles en listOrders()
orders[]               // Order[]
orders[].id
orders[].display_id
orders[].status
orders[].items
orders[].total
orders[].created_at
```

### AccountOrders
```ts
// Order (del listOrders)
order.status: "pending" | "processing" | "shipped" | "delivered" | "cancelled"
order.items[].product_title
order.items[].quantity
order.items[].unit_price
order.items[].thumbnail  // color de la portada (si hay metadata)
```

### AccountAddresses
```ts
// Datos disponibles en listCustomerAddresses()
address.id
address.address_name   // etiqueta ("Casa", "Oficina")
address.first_name
address.last_name
address.address_1
address.address_2
address.city
address.province
address.postal_code
address.phone
address.is_default_shipping
```

### AccountProfile
```ts
// Del retrieveCustomer()
customer.first_name
customer.last_name
customer.email
customer.phone
```

## Mapeo de estados de pedido

| Medusa status | Literaria label | CSS class |
|---------------|----------------|-----------|
| `pending` | Confirmado | `.s0` |
| `processing` | Despachado | `.s1` |
| `completed` | Entregado | `.s2` |
| `cancelled` | Cancelado | `.s0` |

## Importaciones de server actions

```ts
// Existentes en @lib/data/
import { retrieveCustomer } from "@lib/data/customer"
import { retrieveOrder } from "@lib/data/orders"

// Existentes en @lib/data/ (agregar si no existen)
import { listOrders } from "@lib/data/orders"
import { listCustomerAddresses } from "@lib/data/customer"
```
