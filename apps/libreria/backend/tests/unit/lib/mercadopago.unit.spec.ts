import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { MedusaContainer, WebhookActionResult } from "@medusajs/framework/types"
import { validateMercadoPagoAction, ownedMercadoPagoSession, processMercadoPagoWebhook } from "../../../src/lib/mercadopago"
import { POST } from "../../../src/api/hooks/mercadopago/route"
import { processPaymentWorkflow } from "@medusajs/medusa/core-flows"
import { Modules, BigNumber } from "@medusajs/framework/utils"
jest.mock("@medusajs/medusa/core-flows", () => ({ processPaymentWorkflow: jest.fn() }))

function fixture() {
  const session = { id: "payses_1", provider_id: "pp_mercadopago_mercadopago", amount: 100000, currency_code: "cop", payment_collection_id: "paycol_1", data: {} }
  const action = { action: "captured", data: { session_id: "payses_1", amount: new BigNumber(100000) } }
  const payment = { retrievePaymentSession: jest.fn(async()=>session), getWebhookActionAndData: jest.fn(async()=>action), updatePaymentSession: jest.fn() }
  const query = { graph: jest.fn(async()=>({data:[{id:'paycol_1',cart:{id:'cart_1',customer_id:'cus_1'}}]})) }
  const scope = { resolve: (key:string)=> key===Modules.PAYMENT?payment:query } as unknown as MedusaContainer
  const run = jest.fn(async()=>({result:{}}))
  ;(processPaymentWorkflow as unknown as jest.Mock).mockReturnValue({run})
  return {scope,session,action,payment,query,run}
}
describe('Mercado Pago checkout safeguards',()=>{
  it('validates current session amount, provider and currency before completion',async()=>{
    for(const change of [{amount:99999},{provider_id:'pp_system_default'},{currency_code:'usd'}]) {
      const h=fixture();Object.assign(h.session,change)
      await expect(validateMercadoPagoAction(h.scope,h.action as unknown as WebhookActionResult)).rejects.toThrow('sesión vigente')
    }
  })
  it('completes only successful verified actions',async()=>{
    const h=fixture();await processMercadoPagoWebhook(h.scope,{data:{},headers:{},rawData:''})
    expect(h.run).toHaveBeenCalledWith({input:h.action})
  })
  it('updates pending/rejected states without completing carts',async()=>{
    const h=fixture();h.action.action='failed'
    await processMercadoPagoWebhook(h.scope,{data:{},headers:{},rawData:''})
    expect(h.run).not.toHaveBeenCalled()
    expect(h.payment.updatePaymentSession).toHaveBeenCalledWith(expect.objectContaining({status:'error'}))
  })
  it('does not downgrade an authorized payment on a late failure',async()=>{
    const h=fixture();h.action.action='failed';Object.assign(h.session,{authorized_at:new Date()})
    await processMercadoPagoWebhook(h.scope,{data:{},headers:{},rawData:''})
    expect(h.payment.updatePaymentSession).not.toHaveBeenCalled();expect(h.run).not.toHaveBeenCalled()
  })
  it('protects status queries by linked cart ownership',async()=>{
    const h=fixture()
    expect((await ownedMercadoPagoSession(h.scope,'payses_1','cus_1')).cart.id).toBe('cart_1')
    await expect(ownedMercadoPagoSession(h.scope,'payses_1','cus_other')).rejects.toThrow('cuenta')
  })
  it('rejects query/body ID substitution before provider lookup',async()=>{
    const h=fixture();const res={status:jest.fn().mockReturnThis(),json:jest.fn(),sendStatus:jest.fn()} as unknown as MedusaResponse
    await POST({scope:h.scope,body:{data:{id:1}},query:{'data.id':'2'}} as unknown as MedusaRequest,res)
    expect(res.status).toHaveBeenCalledWith(400);expect(h.payment.getWebhookActionAndData).not.toHaveBeenCalled()
  })
  it('does not acknowledge transient provider errors as successful',async()=>{
    const h=fixture();h.payment.getWebhookActionAndData.mockRejectedValue(new Error('network failure'))
    const res={status:jest.fn().mockReturnThis(),json:jest.fn(),sendStatus:jest.fn()} as unknown as MedusaResponse
    await POST({scope:h.scope,body:{type:'payment',data:{id:987}},query:{},headers:{}} as unknown as MedusaRequest,res)
    expect(res.status).toHaveBeenCalledWith(400);expect(res.sendStatus).not.toHaveBeenCalled()
  })
})
