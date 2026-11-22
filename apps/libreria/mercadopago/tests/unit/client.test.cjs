const {test} = require('node:test')
const assert = require('node:assert/strict')
const {MercadoPagoClient}=require('../../dist/client')
test('HTTP client uses official HTTPS origin, server credentials and idempotency',async(t)=>{
  let observed
  t.mock.method(global,'fetch',async(url,options)=>{observed={url,options};return new Response(JSON.stringify({id:123}),{status:201})})
  assert.deepEqual(await new MercadoPagoClient('private-token').request('/v1/payments/1/refunds','POST',{amount:100},'refund_1'),{id:123})
  assert.equal(observed.url,'https://api.mercadopago.com/v1/payments/1/refunds')
  assert.equal(observed.options.headers.Authorization,'Bearer private-token')
  assert.equal(observed.options.headers['X-Idempotency-Key'],'refund_1')
  assert.deepEqual(JSON.parse(observed.options.body),{amount:100})
  assert.ok(observed.options.signal)
})
test('provider errors do not leak credentials or payer response',async(t)=>{
  t.mock.method(global,'fetch',async()=>new Response('sensitive payer data',{status:401}))
  await assert.rejects(new MercadoPagoClient('private-token').request('/users/me'),error=>error.status===401&&!error.message.includes('private-token')&&!error.message.includes('payer'))
})
