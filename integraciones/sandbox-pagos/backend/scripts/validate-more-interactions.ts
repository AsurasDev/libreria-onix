import {Modules} from '@medusajs/framework/utils'
import {readFile} from 'node:fs/promises'
export default async function({container}){
 const service=container.resolve(Modules.PAYMENT), p=JSON.parse(await readFile('/tmp/purchase.json','utf8')), session=await service.retrievePaymentSession(p.session_id), provider=service.paymentProviderService_.retrieveProvider(session.provider_id), result=[]
 const pc=await service.createPaymentCollections({amount:10000,currency_code:'cop'})
 const unpaid=await service.createPaymentSession(pc.id,{provider_id:session.provider_id,amount:10000,currency_code:'cop',data:{}})
 const updated=await service.updatePaymentSession({id:unpaid.id,data:unpaid.data,amount:11000,currency_code:'cop'})
 const get=async(id)=>{const r=await fetch('https://api.mercadopago.com/checkout/preferences/'+id,{headers:{Authorization:'Bearer '+process.env.MERCADOPAGO_ACCESS_TOKEN}});if(!r.ok)throw Error('Preference HTTP '+r.status);return r.json()}
 const old=await get(unpaid.data.preference_id), fresh=await get(updated.data.preference_id)
 result.push({name:'update_unpaid_amount',status:updated.data.preference_id!==unpaid.data.preference_id&&old.expires&&Date.parse(old.expiration_date_to)<Date.now()&&fresh.items[0].unit_price===11000?'passed':'failed'})
 await service.deletePaymentSession(updated.id)
 try{await provider.updatePayment({data:session.data,amount:12000,currency_code:'cop'});result.push({name:'update_captured_amount',status:'failed'})}catch(e){result.push({name:'update_captured_amount',status:'passed',message:e.message})}
 try{await provider.getWebhookActionAndData({data:{type:'payment',data:{id:session.data.payment_id||'182770227635'}},headers:{},rawData:''});result.push({name:'unsigned_webhook',status:'failed'})}catch(e){result.push({name:'unsigned_webhook',status:'passed',message:e.message})}
 const unsupported=await provider.getWebhookActionAndData({data:{type:'merchant_order'},headers:{},rawData:''})
 result.push({name:'unrelated_event',action:unsupported.action})
 const [pay]=await service.listPayments({payment_session_id:session.id});const refunds=await fetch('https://api.mercadopago.com/v1/payments/'+pay.data.payment_id+'/refunds',{headers:{Authorization:'Bearer '+process.env.MERCADOPAGO_ACCESS_TOKEN}});const list=await refunds.json();result.push({name:'provider_refunds_list',http:refunds.status,count:Array.isArray(list)?list.length:undefined})
 console.log('MORE_RESULT '+JSON.stringify(result))
}
