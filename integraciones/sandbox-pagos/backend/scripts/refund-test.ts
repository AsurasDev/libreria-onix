import {Modules} from '@medusajs/framework/utils'
import {readFile,writeFile} from 'node:fs/promises'
export default async function({container}) {
 const p=JSON.parse(await readFile('/tmp/purchase.json','utf8'))
 const payment=container.resolve(Modules.PAYMENT)
 const payments=await payment.listPayments({payment_session_id:p.session_id})
 if(payments.length!==1 || !payments[0].captured_at) throw Error('Expected one captured payment')
 const refunded=await payment.refundPayment({payment_id:payments[0].id,amount:2000})
 await writeFile('/tmp/mp-sandbox-refund-result.json',JSON.stringify({payment_id:refunded.id,refund_id:refunded.data.last_refund_id,amount:2000}),{mode:0o600})
 console.log('Reembolso parcial de prueba confirmado por Mercado Pago: 2.000 COP')
}
