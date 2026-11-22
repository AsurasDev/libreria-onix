import { GET, versionBody } from "../../../../src/api/version/route"

describe("GET /version", () => {
  const previous = { ...process.env }
  afterEach(() => {
    process.env = { ...previous }
  })

  it("devuelve solo el commit y el entorno de Railway", () => {
    process.env.RAILWAY_GIT_COMMIT_SHA = "abc1234"
    process.env.RAILWAY_ENVIRONMENT_NAME = "production"
    process.env.DATABASE_URL = "postgres://secret"
    expect(versionBody()).toEqual({ commit: "abc1234", environment: "production" })
  })

  it("responde unknown fuera de Railway y sin caché", () => {
    delete process.env.RAILWAY_GIT_COMMIT_SHA
    delete process.env.RAILWAY_ENVIRONMENT_NAME
    const headers: Record<string, string> = {}
    let body: unknown
    const res = {
      setHeader: (name: string, value: string) => { headers[name] = value },
      json: (value: unknown) => { body = value },
    }
    GET({} as never, res as never)
    expect(headers["Cache-Control"]).toBe("no-store")
    expect(body).toEqual({ commit: "unknown", environment: "unknown" })
  })
})
