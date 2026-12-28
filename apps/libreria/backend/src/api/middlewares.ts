import { authenticate, defineMiddlewares, AuthenticatedMedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { requireRegisteredCustomer } from "../lib/registered-checkout"

export async function requireOwnedCart(req: AuthenticatedMedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  const customerId = req.auth_context.actor_id
  await requireRegisteredCustomer(req.scope, customerId)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const paymentSession = req.path.endsWith("/payment-sessions")
  let cartId = req.params.id || (req.body as { cart_id?: string }).cart_id
  if (paymentSession) {
    const { data: collections } = await query.graph({ entity: "payment_collection", fields: ["id", "cart.id"], filters: { id: req.params.id } })
    cartId = collections[0]?.cart?.id
  }
  if (!cartId) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "La bolsa debe estar asociada a tu cuenta.")
  }
  const filters = { id: cartId }
  const { data } = await query.graph({ entity: "cart", fields: ["id", "customer_id", "sales_channel_id"], filters })
  if (!data[0] || data[0].customer_id !== customerId ||
      (req.publishable_key_context?.sales_channel_ids?.length && !req.publishable_key_context.sales_channel_ids.includes(data[0].sales_channel_id ?? ""))) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "La bolsa debe estar asociada a tu cuenta.")
  }
  // Decide from the stored cart, even for a tab opened before the cutover.
  const closed = process.env.CLOSED_CHECKOUT_SALES_CHANNEL_IDS
  if (closed) {
    const channels = closed.split(",").map(id => id.trim())
    const channel = data[0].sales_channel_id
    if (!channel || channels.some(id => !/^sc_[A-Za-z0-9_-]+$/.test(id)) || channels.includes(channel)) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Las compras están pausadas en esta tienda.")
    }
  }
  next()
}

/**
 * Books are sold in whole units. Medusa only requires a positive (create) or
 * non-negative (update, where 0 removes the line) number, so fractions such as
 * 1.5 would otherwise be rounded and stored. A missing quantity is left to
 * Medusa's own validation, keeping its defaults and error messages.
 */
function assertWholeQuantity(quantity: unknown, minimum: 0 | 1) {
  if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < minimum) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      minimum === 1
        ? "La cantidad debe ser un número entero mayor que cero."
        : "La cantidad debe ser un número entero igual o mayor que cero."
    )
  }
}

export function requireWholeLineItemQuantity(minimum: 0 | 1) {
  return (req: AuthenticatedMedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
    const body = req.body as { quantity?: unknown } | undefined
    if (body && typeof body === "object" && body.quantity !== undefined) {
      assertWholeQuantity(body.quantity, minimum)
    }
    next()
  }
}

/**
 * POST /store/carts also accepts `items[].quantity` (z.number().gt(0)); without this
 * a client could create a cart holding fractions. Omitted `items` and a missing
 * per-item quantity are left to Medusa's own validation. (Cart update and the other
 * store cart routes accept no items; there is no store batch line-item endpoint.)
 */
export function requireWholeInitialItemQuantities(
  req: AuthenticatedMedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  const body = req.body as { items?: unknown } | undefined
  if (body && typeof body === "object" && Array.isArray(body.items)) {
    for (const item of body.items) {
      if (item && typeof item === "object" && (item as { quantity?: unknown }).quantity !== undefined) {
        assertWholeQuantity((item as { quantity?: unknown }).quantity, 1)
      }
    }
  }
  next()
}

async function requireWishlistAccount(req: AuthenticatedMedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "customer", fields: ["id", "has_account"], filters: { id: req.auth_context.actor_id },
  })
  if (!data[0]?.has_account) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Inicia sesión para guardar libros en tu lista de deseos.")
  next()
}

export default defineMiddlewares({
  routes: [
    {
      matcher: "/admin/akeneo/webhook",
      method: ["POST"],
      bodyParser: { preserveRawBody: true },
    },
    { matcher: "/store/wishlist*", middlewares: [authenticate("customer", ["session", "bearer"]), requireWishlistAccount] },
    { matcher: "/store/customers/me/active-cart", method: "GET" as const, middlewares: [authenticate("customer", ["session", "bearer"])] },
    { matcher: "/store/mercadopago/sessions/:id", method: "GET" as const, middlewares: [authenticate("customer", ["session", "bearer"])] },
    { matcher: "/store/carts", method: "POST" as const, middlewares: [requireWholeInitialItemQuantities] },
    // Anonymous carts must keep working: quantity validation never requires authentication.
    { matcher: "/store/carts/:id/line-items", method: "POST" as const, middlewares: [requireWholeLineItemQuantity(1)] },
    { matcher: "/store/carts/:id/line-items/:line_id", method: "POST" as const, middlewares: [requireWholeLineItemQuantity(0)] },
    ...[
      "/store/carts/:id/complete",
      "/store/payment-collections",
      "/store/payment-collections/:id/payment-sessions",
    ].map((matcher) => ({
      matcher, method: "POST" as const,
      middlewares: [authenticate("customer", ["session", "bearer"]), requireOwnedCart],
    })),
  ],
})
