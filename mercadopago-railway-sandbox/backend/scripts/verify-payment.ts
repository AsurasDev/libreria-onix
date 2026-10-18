import {Modules,ContainerRegistrationKeys} from '@medusajs/framework/utils'
import {readFile} from 'node:fs/promises'
export default async function({container}) {
 const p=JSON.parse(await readFile('/tmp/purchase.json','utf8'))
 const payment=container.resolve(Modules.PAYMENT)
 const session=await payment.retrievePaymentSession(p.session_id)
 const payments=await payment.listPayments({payment_session_id:p.session_id})
 const {data:orders}=await container.resolve(ContainerRegistrationKeys.QUERY).graph({entity:'order_cart',fields:['order_id'],filters:{cart_id:p.cart_id}})
 const order=orders[0]?.order_id ? (await container.resolve(ContainerRegistrationKeys.QUERY).graph({entity:'order',fields:['id','display_id','currency_code','total','items.*','items.tax_lines.*','items.adjustments.*','shipping_methods.*','shipping_methods.tax_lines.*','shipping_methods.adjustments.*'],filters:{id:orders[0].order_id}})).data[0] : null
 console.log('SANDBOX_RESULT '+JSON.stringify({cart_id:p.cart_id,session_id:p.session_id,status:session.status,order_count:orders.length,order_id:orders[0]?.order_id,payment_count:payments.length,captured:!!payments[0]?.captured_at,amount:payments[0]?.amount,payment_id:payments[0]?.data?.payment_id,order:order?{display_id:order.display_id,total:order.total,currency_code:order.currency_code,items:order.items.map(i=>({title:i.title,quantity:i.quantity,unit_price:i.unit_price})),shipping_methods:order.shipping_methods.map(i=>({name:i.name,amount:i.amount}))}:null}))
}
