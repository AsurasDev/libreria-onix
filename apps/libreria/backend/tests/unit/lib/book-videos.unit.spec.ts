import { videoLocation, fetchBookVideos } from "../../../src/lib/book-videos"

describe("book videos", () => {
  it("normalizes known providers without arbitrary iframe HTML or autoplay", () => {
    expect(videoLocation("https://www.youtube-nocookie.com/watch?v=XIaLiGkTJqU&autoplay=1")).toEqual({ kind: "youtube", url: "https://www.youtube.com/watch?v=XIaLiGkTJqU", embed_url: "https://www.youtube-nocookie.com/embed/XIaLiGkTJqU?rel=0" })
    expect(videoLocation("https://www.youtube.com/embed/XIaLiGkTJqU")?.kind).toBe("youtube")
    expect(videoLocation("https://player.vimeo.com/video/123456")?.kind).toBe("vimeo")
    expect(videoLocation("https://vimeo.com/channels/staffpicks")).toBeNull()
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
  it("fails closed without configuration or after an upstream HTTP error", async () => {
    const url=process.env.DIRECTUS_URL,token=process.env.DIRECTUS_TOKEN
    delete process.env.DIRECTUS_URL;delete process.env.DIRECTUS_TOKEN
    await expect(fetchBookVideos("book")).rejects.toThrow("conexión de Directus")
    process.env.DIRECTUS_URL=url;process.env.DIRECTUS_TOKEN=token
    const spy=jest.spyOn(global,"fetch").mockResolvedValue({ok:false,status:502} as Response)
    try { await expect(fetchBookVideos("book")).rejects.toThrow("HTTP 502") } finally { spy.mockRestore() }
  })
  it("uses video files, fallback titles, future-date filtering and pagination", async () => {
    process.env.DIRECTUS_URL="https://directus.example.test";process.env.DIRECTUS_TOKEN="test"
    delete process.env.DIRECTUS_PUBLIC_URL
    const fileId="eea87bf3-d0af-4b3e-ac46-7f9ea2edd847"
    const page=Array.from({length:100},(_,index)=>index===0?{
      id:"file",caption:null,file_id:{id:fileId,type:"video/mp4"},content_audience:null,
    }:{id:`future-${index}`,resource_url:"https://youtu.be/XIaLiGkTJqU",valid_from:"2999-01-01"})
    const spy=jest.spyOn(global,"fetch")
      .mockResolvedValueOnce({ok:true,json:async()=>({data:page})} as Response)
      .mockResolvedValueOnce({ok:true,json:async()=>({data:[{
        id:"fallback",file_id:{id:fileId},resource_url:"https://youtu.be/abcdefghijk",content_audience:"00",
      }]})} as Response)
    try {
      const videos=await fetchBookVideos("book")
      expect(videos).toHaveLength(2)
      expect(videos[0]).toMatchObject({kind:"file",title:"Video del libro",url:`https://directus.example.test/assets/${fileId}`})
      expect(videos[1]).toMatchObject({kind:"youtube",title:"Video del libro"})
      expect(new URL(spy.mock.calls[1][0] as string).searchParams.get("offset")).toBe("100")
    } finally { spy.mockRestore() }
  })
})
