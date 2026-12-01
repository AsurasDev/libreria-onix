import type { AuthenticatedMedusaRequest, MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { POST } from '../../../src/api/store/bookstore-auth/route'
import { GET } from '../../../src/api/hooks/bookstore-auth/destination/route'
import { Modules } from '@medusajs/framework/utils'
const saved = { ...process.env }
afterEach(() => { process.env = { ...saved } })
it('remembers the storefront selected by its key, ignoring supplied callback URLs', async () => {
  process.env.SEGUNDAZO_SALES_CHANNEL_ID = 'sc_used'
  process.env.SEGUNDAZO_STOREFRONT_URL = 'https://used.example'
  const state = 'a'.repeat(64)
  const authenticate = jest.fn().mockResolvedValue({ location: `https://accounts.google.com/?state=${state}` })
  const set = jest.fn()
  const req = { publishable_key_context: { sales_channel_ids: ['sc_used'] }, body: { callback_url: 'https://evil.example' },
    scope: { resolve: (name: string) => name === Modules.AUTH ? { authenticate } : { set } } } as unknown as AuthenticatedMedusaRequest
  const res = { setHeader: jest.fn(), json: jest.fn() } as unknown as MedusaResponse
  await POST(req, res)
  expect(authenticate.mock.calls[0][1].body).toEqual({})
  expect(set).toHaveBeenCalledWith(`bookstore-google:${state}`, 'https://used.example', 1200)
})
it('rejects a cached destination outside the configured storefronts', async () => {
  process.env.SEGUNDAZO_STOREFRONT_URL = 'https://used.example'
  const res = { setHeader: jest.fn(), json: jest.fn() } as unknown as MedusaResponse
  await GET({ query: { state: 'b'.repeat(64) }, scope: { resolve: () => ({ get: async () => 'https://evil.example' }) } } as unknown as MedusaRequest, res)
  expect(res.json).toHaveBeenCalledWith({ destination: null })
})
it('selects Filosófica and rejects ambiguous or incomplete authentication starts', async () => {
  process.env.FILOSOFICA_SALES_CHANNEL_ID='sc_books';process.env.FILOSOFICA_STOREFRONT_URL='https://books.example/path'
  const authenticate=jest.fn().mockResolvedValue({location:'https://accounts.google.com/?state=state'})
  const set=jest.fn();const status=jest.fn().mockReturnThis();const json=jest.fn()
  const make=(channels:string[])=>({publishable_key_context:{sales_channel_ids:channels},url:'https://api/auth',protocol:'https',
    scope:{resolve:(name:string)=>name===Modules.AUTH?{authenticate}:{set}}} as unknown as AuthenticatedMedusaRequest)
  await POST(make(['sc_books']),{setHeader:jest.fn(),json,status} as unknown as MedusaResponse)
  expect(set).toHaveBeenCalledWith('bookstore-google:state','https://books.example',1200)
  await POST(make([]),{status,json} as unknown as MedusaResponse);expect(status).toHaveBeenCalledWith(400)
  await POST(make(['sc_books','other']),{status,json} as unknown as MedusaResponse);expect(status).toHaveBeenCalledWith(400)
  authenticate.mockResolvedValueOnce({})
  await POST(make(['sc_books']),{status,json} as unknown as MedusaResponse);expect(status).toHaveBeenCalledWith(401)
  authenticate.mockResolvedValueOnce({location:'https://accounts.google.com/'})
  await expect(POST(make(['sc_books']),{status,json} as unknown as MedusaResponse)).rejects.toThrow('estado')
})
it('a dedicated backend returns to its own storefront for any single-channel key', async () => {
  process.env.BOOKSTORE_ID = 'filosofica'
  process.env.STOREFRONT_URL = 'https://own.example/path'
  process.env.SEGUNDAZO_STOREFRONT_URL = 'https://used.example'
  const authenticate = jest.fn().mockResolvedValue({ location: 'https://accounts.google.com/?state=state' })
  const set = jest.fn()
  const req = { publishable_key_context: { sales_channel_ids: ['sc_default'] }, url: 'https://api/auth', protocol: 'https',
    scope: { resolve: (name: string) => name === Modules.AUTH ? { authenticate } : { set } } } as unknown as AuthenticatedMedusaRequest
  await POST(req, { setHeader: jest.fn(), json: jest.fn() } as unknown as MedusaResponse)
  expect(set).toHaveBeenCalledWith('bookstore-google:state', 'https://own.example', 1200)
  const allowed = { setHeader: jest.fn(), json: jest.fn() }
  await GET({ query: { state: 'c'.repeat(64) }, scope: { resolve: () => ({ get: async () => 'https://own.example' }) } } as unknown as MedusaRequest, allowed as unknown as MedusaResponse)
  expect(allowed.json).toHaveBeenCalledWith({ destination: 'https://own.example/auth/google/callback' })
  const foreign = { setHeader: jest.fn(), json: jest.fn() }
  await GET({ query: { state: 'c'.repeat(64) }, scope: { resolve: () => ({ get: async () => 'https://used.example' }) } } as unknown as MedusaRequest, foreign as unknown as MedusaResponse)
  expect(foreign.json).toHaveBeenCalledWith({ destination: null })
})
