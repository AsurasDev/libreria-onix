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
