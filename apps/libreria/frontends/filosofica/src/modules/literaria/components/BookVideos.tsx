import { getBookVideos } from "../lib/book-videos"
import BookVideoPlayer from "./BookVideoPlayer"

export default async function BookVideos({ productId }: { productId: string }) {
  const videos = await getBookVideos(productId)
  if (!videos.length) return null
  return <section className="book-videos" aria-label="Videos del libro">
    <h2>Videos del libro</h2>
    {videos.map((video) => <BookVideoPlayer key={video.id} video={video} />)}
  </section>
}
