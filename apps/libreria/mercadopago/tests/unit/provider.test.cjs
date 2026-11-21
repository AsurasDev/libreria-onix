const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createHmac } = require('node:crypto')
const Provider = require('../../dist/service').default
const {equalHex,verifyWebhookSignature} = require('../../dist/security')
const options = {
  accessToken:'test-seller-token', webhookSecret:'webhook-secret', bindingSecret:'a'.repeat(64), mode:'test',
  notificationUrl:'https://api.example.com/hooks/mercadopago', returnUrl:'https://store.example.com/co/checkout/mercadopago',
}
const headers = id => {
  const manifest = `id:${id};request-id:req-1;ts:1700000000;`
  return {'x-request-id':'req-1', 'x-signature':`ts=1700000000,v1=${createHmac('sha256',options.webhookSecret).update(manifest).digest('hex')}`}
}
function harness(overrides={}) {
  const provider = new Provider({}, {...options,...overrides})
  let preference, payment, calls=[]
  provider.client.request = async (path,method='GET',body,key) => {
    calls.push({path,method,body,key})
    if(path==='/users/me') return {id:123,site_id:'MCO',tags:['test_user']}
    if(path==='/checkout/preferences') {
      preference=body
      return {id:'123-pref',init_point:'https://www.mercadopago.com.co/checkout/v1/redirect?pref_id=123-pref'}
    }
    if(path.includes('/refunds')) return {id:42,status:'approved',amount:body.amount}
    if(path==='/v1/payments/987') {
      if(method==='PUT') payment={...payment,...body,status:body.capture?'approved':body.status}
      return payment
    }
    if(path.startsWith('/v1/payments/search')) return {results:payment?Array.isArray(payment)?payment:[payment]:[]}
    if(path.startsWith('/checkout/preferences/')) return {id:'123-pref'}
    throw Error('Unexpected '+path)
  }
  return {provider,calls,get preference(){return preference},set payment(p){payment=p},get payment(){return payment}}
}
async function session(h) {
  const result=await h.provider.initiatePayment({amount:100000,currency_code:'cop',data:{session_id:'payses_123',expected_amount:1,checkout_url:'https://evil.example'},context:{idempotency_key:'payses_123'}})
  h.payment={id:987,status:'approved',transaction_amount:100000,currency_id:'COP',collector_id:123,live_mode:false,external_reference:'payses_123',metadata:h.preference.metadata}
  return result.data
}
test('COP major units, trusted totals, metadata binding, expiry and return URLs',async()=>{
  const h=harness(),data=await session(h)
  assert.equal(h.preference.items[0].unit_price,100000)
  assert.equal(data.expected_amount,100000)
  assert.equal(h.preference.external_reference,'payses_123')
  assert.equal(new URL(h.preference.back_urls.success).searchParams.get('session_id'),'payses_123')
  assert.equal(h.calls.find(c=>c.path==='/checkout/preferences').key,'payses_123')
  assert.equal(h.preference.expires,true)
  assert.match(data.checkout_url,/mercadopago.com.co/)
})
test('test mode refuses a real seller before any checkout creation',async()=>{
  const h=harness();h.provider.client.request=async()=>({id:123,site_id:'MCO',tags:[]})
  await assert.rejects(session(h),/does not match/)
})
test('production mode refuses test sellers',async()=>{const h=harness({mode:'production'});await assert.rejects(session(h),/does not match/)})
test('production seller still requires a live payment',async()=>{
  const h=harness({mode:'production'}),request=h.provider.client.request
  h.provider.client.request=async(path,...args)=>path==='/users/me'?{id:123,site_id:'MCO',tags:[]}:request(path,...args)
  const data=await session(h)
  await assert.rejects(h.provider.authorizePayment({data}),/does not match/)
  h.payment.live_mode=true
  assert.equal((await h.provider.authorizePayment({data})).status,'captured')
})
test('requires Colombian account, COP, positive and precise amount',async()=>{
  const h=harness()
  for(const amount of [0,-1,NaN,100.001]) await assert.rejects(h.provider.initiatePayment({amount,currency_code:'cop'}))
  await assert.rejects(h.provider.initiatePayment({amount:100,currency_code:'usd'}),/COP/)
  h.provider.client.request=async()=>({id:123,site_id:'MLB',tags:['test_user']})
  await assert.rejects(session(h),/Colombian/)
})
test('approved payment authorizes and capture does not charge twice',async()=>{
  const h=harness(),data=await session(h)
  const auth=await h.provider.authorizePayment({data})
  assert.equal(auth.status,'captured');assert.equal(auth.data.payment_id,987)
  await h.provider.capturePayment({data:auth.data})
  assert.equal(h.calls.filter(c=>c.path==='/v1/payments/987'&&c.method==='PUT').length,0)
})
test('pending and rejected payments never authorize a purchase',async()=>{
  const h=harness(),data=await session(h)
  for(const [status,expected] of [['pending','pending'],['in_process','pending'],['rejected','error'],['cancelled','canceled']]) {
    h.payment.status=status
    assert.equal((await h.provider.authorizePayment({data})).status,expected)
    await assert.rejects(h.provider.capturePayment({data}),/not been captured/)
  }
})
test('search chooses successful attempt over newer rejected one',async()=>{
  const h=harness(),data=await session(h),approved=h.payment
  h.payment=[{...approved,id:988,status:'rejected'},approved]
  assert.equal((await h.provider.authorizePayment({data})).status,'captured')
})
test('rejects wrong amount, currency, seller, mode, reference and metadata',async()=>{
  for(const change of [{transaction_amount:1},{currency_id:'USD'},{collector_id:456},{live_mode:undefined},{external_reference:'payses_other'},{metadata:{mode:'production'}}]) {
    const h=harness(),data=await session(h);h.payment={...h.payment,...change}
    await assert.rejects(h.provider.authorizePayment({data}))
  }
})
test('Checkout Pro test-user payments may report live_mode=true',async()=>{
  const h=harness(),data=await session(h);h.payment.live_mode=true
  assert.equal((await h.provider.authorizePayment({data})).status,'captured')
})
test('current session amount must match even if original binding is valid',async()=>{
  const h=harness(),data=await session(h)
  await assert.rejects(h.provider.authorizePayment({data:{...data,expected_amount:200000}}),/current checkout/)
})
test('valid signed webhook fetches authoritative payment, duplicates remain safe actions',async()=>{
  const h=harness();await session(h)
  const payload={data:{type:'payment',data:{id:987},status:'rejected'},headers:headers('987')}
  for(let i=0;i<2;i++) {
    const action=await h.provider.getWebhookActionAndData(payload)
    assert.equal(action.action,'captured');assert.equal(action.data.session_id,'payses_123')
    assert.equal(Number(action.data.amount),100000)
  }
})
test('invalid or missing signature and mismatched ID rejected before API lookup',async()=>{
  const h=harness();await session(h);const count=h.calls.length
  for(const hs of [{},{...headers('987'),'x-request-id':'other'},headers('999')]) {
    await assert.rejects(h.provider.getWebhookActionAndData({data:{type:'payment',data:{id:987}},headers:hs}),/signature/)
  }
  assert.equal(h.calls.length,count)
  assert.equal(verifyWebhookSignature(options.webhookSecret,'987',{'x-signature':'ts=1,ts=2,v1='+'a'.repeat(64),'x-request-id':'req'}),false)
})
test('non-success or unrelated webhooks do not complete carts',async()=>{
  const h=harness();await session(h)
  for(const [status,action] of [['pending','pending'],['rejected','failed'],['cancelled','canceled'],['refunded','not_supported'],['charged_back','not_supported']]) {
    h.payment.status=status
    assert.equal((await h.provider.getWebhookActionAndData({data:{type:'payment',data:{id:987}},headers:headers('987')})).action,action)
  }
  assert.equal((await h.provider.getWebhookActionAndData({data:{type:'merchant_order'},headers:{}})).action,'not_supported')
})
test('refund uses operation key, supports partial refunds, and refuses missing key',async()=>{
  const h=harness(),data=await session(h)
  await assert.rejects(h.provider.refundPayment({data,amount:20000}),/idempotency/)
  const result=await h.provider.refundPayment({data,amount:20000,context:{idempotency_key:'refund_1'}})
  const call=h.calls.find(c=>c.path.endsWith('/refunds'))
  assert.equal(call.key,'refund_1');assert.deepEqual(call.body,{amount:20000});assert.equal(result.data.last_refund_id,42)
})
test('cancel expires unused checkout; captured payment requires refund',async()=>{
  const h=harness(),data=await session(h)
  await assert.rejects(h.provider.cancelPayment({data}),/refunded/)
  h.payment.status='pending'
  await h.provider.cancelPayment({data})
  assert.equal(h.payment.status,'cancelled')
  assert.ok(h.calls.find(c=>c.path==='/checkout/preferences/123-pref'))
})
test('changed amounts cannot overwrite a pending or captured payment',async()=>{
  const h=harness(),data=await session(h)
  await assert.rejects(h.provider.updatePayment({data,amount:200000,currency_code:'cop'}),/Resolve/)
})
test('checkout rejects missing session IDs and untrusted redirect URLs',async()=>{
  await assert.rejects(harness().provider.initiatePayment({amount:100,currency_code:'cop',data:{}}),/session ID/)
  for(const init_point of [undefined,'http://www.mercadopago.com.co/checkout','https://evil.example/checkout']) {
    const h=harness(),request=h.provider.client.request
    h.provider.client.request=async(path,...args)=>path==='/checkout/preferences'
      ? {id:'bad-pref',init_point}:request(path,...args)
    await assert.rejects(h.provider.initiatePayment({
      amount:100,currency_code:'cop',data:{session_id:'payses_redirect'}
    }),/checkout URL|Unexpected Mercado Pago/)
  }
  const h=harness()
  await h.provider.initiatePayment({amount:100,currency_code:'cop',data:{session_id:'payses_nokey'}})
  assert.equal(h.calls.find(call=>call.path==='/checkout/preferences').key,'payses_nokey')
})
test('lookup validates payment IDs and represents an empty search as pending',async()=>{
  const invalid=harness()
  await assert.rejects(invalid.provider.getPaymentStatus({data:{payment_id:'not-a-number'}}),/Invalid Mercado Pago payment ID/)
  await assert.rejects(invalid.provider.getPaymentStatus({data:{}}),/Missing Medusa session ID/)

  const empty=harness(),request=empty.provider.client.request
  empty.provider.client.request=async(path,...args)=>path.startsWith('/v1/payments/search')?{}:request(path,...args)
  const result=await empty.provider.getPaymentStatus({data:{session_id:'payses_empty'}})
  assert.deepEqual(result,{status:'pending',data:{session_id:'payses_empty'}})
  await assert.rejects(empty.provider.capturePayment({}),/Missing Medusa session ID/)
})
test('authorized payments can be retrieved and captured exactly once',async()=>{
  const h=harness(),data=await session(h)
  h.payment.status='authorized'
  assert.equal((await h.provider.authorizePayment({data})).status,'authorized')
  assert.equal((await h.provider.retrievePayment({data})).data.provider_status,'authorized')
  const captured=await h.provider.capturePayment({data,context:{idempotency_key:'capture_1'}})
  assert.equal(captured.data.provider_status,'approved')
  const call=h.calls.find(row=>row.path==='/v1/payments/987'&&row.method==='PUT')
  assert.deepEqual(call.body,{capture:true});assert.equal(call.key,'capture_1')
})
test('missing metadata and binding never validate a payment',async()=>{
  for(const mutate of [
    payment=>{delete payment.metadata},
    payment=>{delete payment.metadata.binding},
  ]) {
    const h=harness(),data=await session(h);mutate(h.payment)
    await assert.rejects(h.provider.authorizePayment({data}))
  }
})
test('refund rejects absent payments, invalid states and unconfirmed responses',async()=>{
  const absent=harness()
  await assert.rejects(absent.provider.refundPayment({amount:100,data:{session_id:'payses_absent'},context:{idempotency_key:'refund_absent'}}),/not refundable/)
  await assert.rejects(absent.provider.refundPayment({amount:100,context:{idempotency_key:'refund_nodata'}}),/Missing Medusa session ID/)
  for(const response of [{id:1,status:'rejected',amount:100},{id:1,status:'approved',amount:99}]) {
    const h=harness(),data=await session(h),request=h.provider.client.request
    h.provider.client.request=async(path,...args)=>path.includes('/refunds')?response:request(path,...args)
    await assert.rejects(h.provider.refundPayment({data,amount:100,context:{idempotency_key:'refund_bad'}}),/did not confirm/)
  }
  const rejected=harness(),data=await session(rejected);rejected.payment.status='rejected'
  await assert.rejects(rejected.provider.refundPayment({data,amount:100,context:{idempotency_key:'refund_rejected'}}),/not refundable/)
})
test('cancel, delete and preference expiry fail closed on provider mismatches',async()=>{
  const unconfirmed=harness(),data=await session(unconfirmed),request=unconfirmed.provider.client.request
  unconfirmed.payment.status='authorized'
  unconfirmed.provider.client.request=async(path,method,...args)=>path==='/v1/payments/987'&&method==='PUT'
    ? {...unconfirmed.payment,status:'pending'}:request(path,method,...args)
  await assert.rejects(unconfirmed.provider.cancelPayment({data,context:{idempotency_key:'cancel_1'}}),/confirm cancellation/)

  const invalid=harness(),invalidData=await session(invalid);invalid.payment.status='rejected'
  await assert.rejects(invalid.provider.cancelPayment({data:{...invalidData,preference_id:'bad/id'}}),/preference ID/)

  const deleted=harness(),deletedData=await session(deleted);deleted.payment=undefined
  const result=await deleted.provider.deletePayment({data:deletedData})
  assert.equal(result.data.provider_status,'cancelled')
  assert(deleted.calls.some(call=>call.path==='/checkout/preferences/123-pref'))
})
test('updates preserve equal totals and replace only an unused checkout',async()=>{
  const same=harness(),data=await session(same)
  assert.deepEqual(await same.provider.updatePayment({data,amount:100000,currency_code:'cop'}),{data})
  await assert.rejects(same.provider.updatePayment({data,amount:100000,currency_code:'usd'}),/Resolve/)

  const replacement=harness(),old=await session(replacement);replacement.payment=undefined
  const updated=await replacement.provider.updatePayment({data:old,amount:200000,currency_code:'cop'})
  assert.equal(updated.status,'pending');assert.equal(updated.data.expected_amount,200000)
  assert.equal(replacement.calls.filter(call=>call.path.startsWith('/checkout/preferences/')).length,1)
  assert.equal(replacement.calls.filter(call=>call.path==='/checkout/preferences').length,2)
  await assert.rejects(replacement.provider.updatePayment({amount:100,currency_code:'cop'}),/Missing Medusa session ID/)
})
test('webhooks reject missing IDs and map every supported or unknown state',async()=>{
  const h=harness();await session(h)
  await assert.rejects(h.provider.getWebhookActionAndData({data:{type:'payment',data:{}},headers:{}}),/signature/)
  for(const [status,action] of [['authorized','authorized'],['in_process','pending'],['unknown','not_supported']]) {
    h.payment.status=status
    assert.equal((await h.provider.getWebhookActionAndData({
      data:{type:'payment',data:{id:987}},headers:headers('987')
    })).action,action)
  }
})
test('hex and webhook signature parsing reject malformed secondary operands',()=>{
  assert.equal(equalHex('a'.repeat(64),'not-hex'),false)
  assert.equal(verifyWebhookSignature(options.webhookSecret,'987',{
    'x-request-id':'req-1','x-signature':'ts=1700000000,v1='
  }),false)
})
test('configuration fails closed without secrets, HTTPS or explicit mode',()=>{
  for(const change of [{bindingSecret:'short'},{mode:'mock'},{notificationUrl:'http://localhost:9000'},{accessToken:''},{preferenceTtlMinutes:0}]) assert.throws(()=>new Provider({}, {...options,...change}))
})
