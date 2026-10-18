import {Modules} from '@medusajs/framework/utils'
import {readFile,writeFile} from 'node:fs/promises'
export default async function({container}) {
 const fixture=JSON.parse(await readFile('/tmp/purchase.json','utf8'))
 const service=container.resolve(Modules.PAYMENT)
 const [payment]=await service.listPayments({payment_session_id:fixture.session_id})
 const session=await service.retrievePaymentSession(fixture.session_id)
 const provider=service.paymentProviderService_.retrieveProvider(session.provider_id)
 const result:any={order_payment:payment.id,checks:[]}
 const original=globalThis.fetch
 globalThis.fetch=async(...args:any[])=>{const r=await original(...args as [any,any]); if(!r.ok){const b=await r.clone().json().catch(()=>({})); result.provider_error={http:r.status,error:b.error,message:b.message,status:b.status,cause:b.cause?.map((c:any)=>({code:c.code,description:c.description}))}} return r}
 const before=await service.listRefunds({payment_id:payment.id})
 try {await service.refundPayment({payment_id:payment.id,amount:2000});result.checks.push({name:'refund_2000',status:'passed'})} catch(e:any){result.checks.push({name:'refund_2000',status:'blocked',message:e.message})}
 const after=await service.listRefunds({payment_id:payment.id})
 result.checks.push({name:'refund_records',before:before.length,after:after.length})
 try {await service.cancelPayment(payment.id); result.checks.push({name:'captured_cancel',status:'unexpected_success'})}catch(e:any){result.checks.push({name:'captured_cancel',status:'passed',message:e.message})}
 const status=await provider.getPaymentStatus({data:session.data})
 result.checks.push({name:'retrieve_status',status:status.status,provider_status:status.data?.provider_status})
 const pc=await service.createPaymentCollections({amount:10000,currency_code:'cop'})
 const unpaid=await service.createPaymentSession(pc.id,{provider_id:session.provider_id,amount:10000,currency_code:'cop',data:{}})
 await service.deletePaymentSession(unpaid.id)
 const response=await original('https://api.mercadopago.com/checkout/preferences/'+unpaid.data.preference_id,{headers:{Authorization:'Bearer '+process.env.MERCADOPAGO_ACCESS_TOKEN}})
 const preference:any=await response.json()
 result.checks.push({name:'unpaid_cancel_expiry',status:response.ok&&preference.expires&&Date.parse(preference.expiration_date_to)<Date.now()?'passed':'failed'})
 const persisted=await service.retrievePayment(payment.id)
 result.checks.push({name:'captured_payment_preserved',status:persisted.captured_at&&!persisted.canceled_at?'passed':'failed'})
 await writeFile('/tmp/mp-interactions-result.json',JSON.stringify(result,null,2),{mode:0o600})
 console.log('INTERACTIONS_RESULT '+JSON.stringify(result))
}
