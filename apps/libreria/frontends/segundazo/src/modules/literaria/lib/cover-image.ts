/** Transform only our public Directus assets; leave publisher/external URLs intact. */
export function coverImage(src: string, priority = false) {
  try {
    const url = new URL(src)
    if (url.protocol !== "https:" || url.hostname !== "directus-production-664a.up.railway.app"
      || !/^\/assets\/[a-f0-9-]{36}$/.test(url.pathname) || url.search) return { src }
    const resized = (width: number) => `${src}?width=${width}&quality=75&format=webp`
    return {
      src: resized(priority ? 640 : 320),
      srcSet: [320, 640, 960].map(width => `${resized(width)} ${width}w`).join(", "),
      sizes: priority
        ? "(max-width: 767px) 90vw, (max-width: 1199px) 45vw, 640px"
        : "(max-width: 600px) 46vw, (max-width: 1000px) 30vw, 320px",
    }
  } catch { return { src } }
}
