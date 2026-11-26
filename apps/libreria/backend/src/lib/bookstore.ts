/**
 * Which bookstore a backend serves (ADR 0001).
 *
 * BOOKSTORE_ID set: the backend belongs to one bookstore. Its store's default
 * sales channel is that bookstore's channel, STOREFRONT_URL is its storefront,
 * and anything addressed to another bookstore is rejected.
 * BOOKSTORE_ID unset: the shared backend of the transition. Literaria is the
 * default channel; Filosófica and Segundazo come from their *_SALES_CHANNEL_ID.
 */
export const BOOKSTORE_IDS = ["literaria", "filosofica", "segundazo-libros"] as const
export type BookstoreId = (typeof BOOKSTORE_IDS)[number]

const BRANDS: Record<BookstoreId, string> = {
  literaria: "Literaria",
  filosofica: "Filosófica",
  "segundazo-libros": "Segundazo Libros",
}

type Env = Record<string, string | undefined>

export type Bookstore = { id: BookstoreId; brand: string; url: string | undefined }

/** The bookstore of a dedicated backend, or undefined on the shared backend. */
export function singleBookstore(env: Env = process.env): BookstoreId | undefined {
  const id = env.BOOKSTORE_ID?.trim()
  if (!id) return undefined
  if (!(BOOKSTORE_IDS as readonly string[]).includes(id)) {
    throw new Error(`BOOKSTORE_ID desconocido: ${id}. Usa ${BOOKSTORE_IDS.join(", ")}.`)
  }
  return id as BookstoreId
}

function bookstore(id: BookstoreId, url: string | undefined): Bookstore {
  return { id, brand: BRANDS[id], url }
}

/**
 * Bookstore that owns a sales channel, with its configured storefront origin.
 * With defaultChannelId, a channel that is neither the default nor a
 * configured bookstore channel is unknown (undefined); without it, the shared
 * backend falls back to Literaria, as the arrival e-mails always did.
 */
export function bookstoreForChannel(channelId: string, defaultChannelId?: string, env: Env = process.env): Bookstore | undefined {
  const single = singleBookstore(env)
  if (single) {
    return defaultChannelId === undefined || channelId === defaultChannelId ? bookstore(single, env.STOREFRONT_URL) : undefined
  }
  if (env.FILOSOFICA_SALES_CHANNEL_ID && channelId === env.FILOSOFICA_SALES_CHANNEL_ID) {
    return bookstore("filosofica", env.FILOSOFICA_STOREFRONT_URL)
  }
  if (env.SEGUNDAZO_SALES_CHANNEL_ID && channelId === env.SEGUNDAZO_SALES_CHANNEL_ID) {
    return bookstore("segundazo-libros", env.SEGUNDAZO_STOREFRONT_URL)
  }
  if (defaultChannelId !== undefined && channelId !== defaultChannelId) return undefined
  return bookstore("literaria", env.LITERARIA_STOREFRONT_URL)
}

/** False when a dedicated backend receives data for another bookstore. */
export function acceptsBookstore(id: string, env: Env = process.env): boolean {
  const single = singleBookstore(env)
  return single === undefined || single === id
}
