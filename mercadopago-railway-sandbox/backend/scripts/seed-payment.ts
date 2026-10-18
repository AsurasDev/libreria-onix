import { Modules } from '@medusajs/framework/utils'
import { createCartWorkflow, createRegionsWorkflow, createPaymentCollectionForCartWorkflow } from '@medusajs/medusa/core-flows'
import { writeFile } from 'node:fs/promises'
export default async function({container}) {
 const customers = await container.resolve(Modules.CUSTOMER).listCustomers({email:'mp-sandbox@example.com'})
 const customer = customers[0] || await container.resolve(Modules.CUSTOMER).createCustomers({email:'mp-sandbox@example.com',has_account:true})
 const channels = await container.resolve(Modules.SALES_CHANNEL).listSalesChannels({name:'Mercado Pago sandbox'})
 const channel = channels[0] || await container.resolve(Modules.SALES_CHANNEL).createSalesChannels({name:'Mercado Pago sandbox'})
 const existingRegions = await container.resolve(Modules.REGION).listRegions({name:'Colombia sandbox'})
 const {result:regions} = existingRegions.length ? {result:existingRegions} : await createRegionsWorkflow(container).run({input:{regions:[{name:'Colombia sandbox',currency_code:'cop',countries:['co'],automatic_taxes:false,payment_providers:['pp_mercadopago_mercadopago']}]}})
 const address={first_name:'Prueba',last_name:'Comprador',address_1:'Direccion de prueba',city:'Bogota',country_code:'co',postal_code:'110111'}
 const {result:cart} = await createCartWorkflow(container).run({input:{region_id:regions[0].id,sales_channel_id:channel.id,customer_id:customer.id,email:customer.email,shipping_address:address,billing_address:address,items:[{title:'Libro de prueba Mercado Pago',quantity:1,unit_price:10000,requires_shipping:false}]}})
 const {result:collection}=await createPaymentCollectionForCartWorkflow(container).run({input:{cart_id:cart.id}})
 const session=await container.resolve(Modules.PAYMENT).createPaymentSession(collection.id,{provider_id:'pp_mercadopago_mercadopago',amount:10000,currency_code:'cop',data:{}})
 await writeFile('/tmp/purchase.json',JSON.stringify({cart_id:cart.id,customer_id:customer.id,session_id:session.id,checkout_url:session.data.checkout_url},null,2),{mode:0o600})
 console.log('Preferencia real de prueba creada: 10.000 COP; sesión '+session.id)
}
