"use client"
import { useState } from "react"
import type { BookVideo } from "../lib/book-videos"

export default function BookVideoPlayer({ video }: { video: BookVideo }) {
  const [loaded, setLoaded] = useState(false)
  return <figure className="book-video">
    <figcaption>{video.title}</figcaption>
    {loaded ? video.kind === "file" ? <video controls preload="metadata" src={video.url} aria-label={video.title} /> :
      <iframe src={video.embed_url} title={video.title} allow="fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> :
      <button type="button" className="book-video__load" onClick={() => setLoaded(true)} aria-label={`Cargar video: ${video.title}`}>▶ Ver video</button>}
    <a href={video.url} target="_blank" rel="noopener noreferrer">Abrir video en su sitio original ↗</a>
  </figure>
}
