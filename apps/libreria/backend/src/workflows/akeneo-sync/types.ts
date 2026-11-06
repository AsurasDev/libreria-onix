// Tipos del payload de eventos de Akeneo Connect Webhooks (feature 011).
// Ver contracts/akeneo-webhook.md en specs/011-akeneo-pim-source-of-truth/ para el contrato.

export type AkeneoEventType =
  | "product.created"
  | "product.updated"
  | "product.removed"
  | "category.created"
  | "category.updated"
  | "category.removed"
  | "reference_entity_record.created"
  | "reference_entity_record.updated"
  | "reference_entity_record.removed"

export interface AkeneoWebhookEvent {
  event_type: AkeneoEventType
  event_id: string
  event_datetime: string
  author: string
  author_type: string
  pim_source: string
  data: {
    resource: Record<string, unknown>
  }
}

export interface AkeneoWebhookPayload {
  events: AkeneoWebhookEvent[]
}

export interface AkeneoProductResource {
  identifier: string
  enabled: boolean
  family?: string
  categories?: string[]
  values?: {
    label?: { data: string }[]
    subtitle?: { data: string }[]
    description?: { data: string }[]
    author?: { data: string }[]
    author_label?: { data: string }[]
    publisher?: { data: string }[]
    publisher_code?: { data: string }[]
    publisher_logo_url?: { data: string }[]
    subjects?: { data: string[] }[]
    genre?: { data: string }[]
    cover_url?: { data: string }[]
    page_count?: { data: string }[]
    product_form?: { data: string }[]
    format?: { data: string }[]
    publication_date?: { data: string }[]
    year?: { data: string }[]
    language?: { data: string }[]
    lang?: { data: string }[]
    country?: { data: string }[]
    sales_territory?: { data: string[] }[]
    weight?: { data: string }[]
    height?: { data: string }[]
    width?: { data: string }[]
    edition_type?: { data: string }[]
    edition_number?: { data: string }[]
    edition_statement?: { data: string }[]
    audience?: { data: string }[]
    price?: { data: { amount: string; currency: string } }[]
    e2e_run_id?: { data: string }[]
    [key: string]: unknown
  }
}

export interface AkeneoCategoryResource {
  code: string
  parent?: string | null
  labels?: Record<string, string>
}

export interface AkeneoAuthorResource {
  code: string
  labels?: Record<string, string>
  values?: {
    bio?: { data: string }[]
    country?: { data: string }[]
    born?: { data: string }[]
    died?: { data: string }[]
    photo?: { data: string }[]
    [key: string]: unknown
  }
}

// Resultado de aplicar un evento individual del lote — usado para ensamblar la
// respuesta 207 Multi-Status cuando el resultado del lote es mixto (FR-012).
export type AkeneoEventOutcome =
  | { event_id: string; status: "applied" }
  | { event_id: string; status: "retrying" }
  | { event_id: string; status: "failed"; reason: string }
