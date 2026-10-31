import "server-only"
export type BookVideo = { id: string; title: string; url: string; embed_url?: string; kind: "youtube" | "vimeo" | "file" }
export async function getBookVideos(productId: string): Promise<BookVideo[]> {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL}/store/book-videos/${encodeURIComponent(productId)}`, {
      headers: { "x-publishable-api-key": process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY ?? "" },
      cache: "no-store", signal: AbortSignal.timeout(12000),
    })
    if (!response.ok) throw new Error(`Videos HTTP ${response.status}`)
    return ((await response.json()) as { videos: BookVideo[] }).videos
  } catch {
    console.warn("[book-videos] No se pudieron consultar los videos")
    return []
  }
}
