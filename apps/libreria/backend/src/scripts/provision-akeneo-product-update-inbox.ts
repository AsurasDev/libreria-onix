import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/** Add the inbox before enabling subscriptions. Deployment does not run this script. */
export default async function provisionAkeneoProductUpdateInbox({ container }: ExecArgs) {
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  await db.transaction(async trx => {
    await trx.raw(`
      CREATE TABLE IF NOT EXISTS public.akeneo_product_update_inbox (
        event_id text PRIMARY KEY CHECK (event_id ~ '^[a-z0-9-]{1,128}$'),
        isbn text NOT NULL CHECK (isbn ~ '^[0-9]{13}$'),
        status text NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'running', 'applied', 'unchanged', 'no_inventory', 'no_product', 'not_ready', 'failed')),
        attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
        next_attempt_at timestamptz NOT NULL DEFAULT now(),
        lease_token uuid,
        lease_expires_at timestamptz,
        last_outcome text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT akeneo_product_update_running_lease CHECK (
          (status = 'running' AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL) OR
          (status <> 'running' AND lease_token IS NULL AND lease_expires_at IS NULL)
        )
      )
    `)
    await trx.raw(`
      CREATE INDEX IF NOT EXISTS akeneo_product_update_inbox_pending
        ON public.akeneo_product_update_inbox (next_attempt_at, event_id) WHERE status = 'pending'
    `)
    await trx.raw(`
      CREATE INDEX IF NOT EXISTS akeneo_product_update_inbox_running
        ON public.akeneo_product_update_inbox (lease_expires_at, event_id) WHERE status = 'running'
    `)
  })
}
