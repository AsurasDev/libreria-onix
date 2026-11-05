export type BookVideo = { id: string; title: string; url: string; embed_url?: string; kind: "youtube" | "vimeo" | "file" }

export function videoLocation(value: unknown): Omit<BookVideo, "id" | "title"> | null {
  if (typeof value !== "string") return null
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null
    const host = url.hostname, parts = url.pathname.replace(/^\/|\/$/g, "").split("/")
    if (["youtube.com", "www.youtube.com", "www.youtube-nocookie.com", "youtube-nocookie.com", "youtu.be"].includes(host)) {
      const id = host === "youtu.be" && parts.length === 1 ? parts[0] : url.pathname === "/watch" ? url.searchParams.get("v") :
        parts.length === 2 && ["embed", "shorts"].includes(parts[0]) ? parts[1] : ""
      return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? {
        kind: "youtube", url: `https://www.youtube.com/watch?v=${id}`, embed_url: `https://www.youtube-nocookie.com/embed/${id}?rel=0`,
      } : null
    }
    if (["vimeo.com", "www.vimeo.com", "player.vimeo.com"].includes(host)) {
      const id = parts[parts.length - 1]
      return /^\d+$/.test(id) && (parts.length === 1 || parts.length === 2 && parts[0] === "video") ? {
        kind: "vimeo", url: `https://vimeo.com/${id}`, embed_url: `https://player.vimeo.com/video/${id}`,
      } : null
    }
    const assetBase = process.env.DIRECTUS_PUBLIC_URL || process.env.DIRECTUS_URL
    const directusHost = assetBase ? new URL(assetBase).hostname : ""
    if (host === directusHost && /^\/assets\/[a-f0-9-]{36}$/.test(url.pathname) ||
        ["cms.anagrama-ed.es", "www.anagrama-ed.es", "anagrama-ed.es"].includes(host) && /\.(mp4|webm)$/i.test(url.pathname)) {
      url.hash = ""
      return { kind: "file", url: url.href }
    }
  } catch { /* Invalid resource URL: omit it from the storefront. */ }
  return null
}

/** Fila de supporting_resources tal como la devuelve Directus. */
type VideoResourceRow = {
  id: string
  content_audience?: string | null
  valid_from?: string | null
  valid_until?: string | null
  file_id?: { id?: string | null; type?: string | null } | null
  resource_url?: unknown
  caption?: string | null
}

export async function fetchBookVideos(bookId: string): Promise<BookVideo[]> {
  const base = process.env.DIRECTUS_URL, token = process.env.DIRECTUS_TOKEN
  if (!base || !token) throw new Error("Falta la conexión de Directus")
  const result: BookVideo[] = [], seen = new Set<string>()
  const today = new Date().toISOString().slice(0, 10)
  for (let offset = 0; ; offset += 100) {
    const query = new URLSearchParams({ "filter[book_id][_eq]": bookId, "filter[resource_mode][_eq]": "05",
      fields: "id,resource_url,caption,content_audience,valid_from,valid_until,file_id.id,file_id.type", sort: "id", limit: "100", offset: String(offset) })
    const response = await fetch(`${base.replace(/\/$/, "")}/items/supporting_resources?${query}`, {
      headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error(`Directus videos HTTP ${response.status}`)
    const { data } = await response.json() as { data: VideoResourceRow[] }
    for (const row of data) {
      if (![null, undefined, "00", "03"].includes(row.content_audience) || row.valid_from && row.valid_from.slice(0, 10) > today || row.valid_until && row.valid_until.slice(0, 10) < today) continue
      const file = row.file_id
      const value = file?.id && file?.type?.startsWith("video/") ? `${(process.env.DIRECTUS_PUBLIC_URL || base).replace(/\/$/, "")}/assets/${file.id}` : row.resource_url
      const video = videoLocation(value)
      if (!video || seen.has(video.url)) continue
      seen.add(video.url)
      result.push({ id: row.id, title: row.caption || "Video del libro", ...video })
    }
    if (data.length < 100) break
  }
  return result
}
