import { videoLocation, fetchBookVideos } from "../../../src/lib/book-videos"

describe("book videos", () => {
  it("normalizes known providers without arbitrary iframe HTML or autoplay", () => {
    expect(videoLocation("https://www.youtube-nocookie.com/watch?v=XIaLiGkTJqU&autoplay=1")).toEqual({ kind: "youtube", url: "https://www.youtube.com/watch?v=XIaLiGkTJqU", embed_url: "https://www.youtube-nocookie.com/embed/XIaLiGkTJqU?rel=0" })
    expect(videoLocation("https://player.vimeo.com/video/123456")?.kind).toBe("vimeo")
  })
  it("rejects unsafe hosts, protocols, credentials, ports and invalid provider ids", () => {
    for (const value of ["javascript:alert(1)", "https://youtube.com.evil.test/embed/XIaLiGkTJqU", "https://youtube.com@evil.test/x", "http://www.youtube.com/watch?v=XIaLiGkTJqU", "https://www.youtube.com:444/watch?v=XIaLiGkTJqU", "https://www.youtube.com/user/EditorialAnagrama", null]) expect(videoLocation(value)).toBeNull()
  })
  it("supports videos uploaded to Directus and publisher MP4 files", () => {
    process.env.DIRECTUS_PUBLIC_URL = "https://assets.example.test"
    expect(videoLocation("https://assets.example.test/assets/eea87bf3-d0af-4b3e-ac46-7f9ea2edd847")?.kind).toBe("file")
    expect(videoLocation("https://cms.anagrama-ed.es/video.mp4")?.kind).toBe("file")
  })
  it("omits private, expired and unsafe resources and deduplicates provider URLs", async () => {
    process.env.DIRECTUS_URL = "https://directus.example.test"; process.env.DIRECTUS_TOKEN = "test"
    const row = { id: "one", caption: "Video", resource_url: "https://youtu.be/XIaLiGkTJqU", content_audience: "03" }
    const spy = jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({ data: [row, { ...row, id: "duplicate" }, { ...row, resource_url: "https://youtu.be/abcdefghijk", content_audience: "02" }, { ...row, resource_url: "https://youtu.be/abcdefghijk", valid_until: "2000-01-01" }, { ...row, resource_url: "javascript:alert(1)" }] }) } as Response)
    try { expect(await fetchBookVideos("book")).toHaveLength(1) } finally { spy.mockRestore() }
  })
})
