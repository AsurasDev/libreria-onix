import {Modules,ContainerRegistrationKeys,ProductStatus} from '@medusajs/framework/utils'
import {createProductsWorkflow,createStockLocationsWorkflow,linkSalesChannelsToStockLocationWorkflow,createShippingOptionsWorkflow,createCartWorkflow,addShippingMethodToCartWorkflow,createPaymentCollectionForCartWorkflow} from '@medusajs/medusa/core-flows'
import {readFile,writeFile} from 'node:fs/promises'
export default async function({container}) {
 const source=JSON.parse(await readFile('/tmp/production-books.json','utf8')).products
 const channel=(await container.resolve(Modules.SALES_CHANNEL).listSalesChannels({name:'Mercado Pago sandbox'}))[0]
 const region=(await container.resolve(Modules.REGION).listRegions({name:'Colombia sandbox'}))[0]
 const customer=(await container.resolve(Modules.CUSTOMER).listCustomers({email:'mp-sandbox@example.com'}))[0]
 const fulfillment=container.resolve(Modules.FULFILLMENT), link=container.resolve(ContainerRegistrationKeys.LINK)
 const profiles=await fulfillment.listShippingProfiles({type:'default'})
 const profile=profiles[0] || await fulfillment.createShippingProfiles({name:'Libros sandbox',type:'default'})
 const productService=container.resolve(Modules.PRODUCT)
 let products=[]
 for(const p of source){
  const old=(await productService.listProducts({handle:p.handle}))[0]
  if(old){products.push(old);continue}
  const metadata={...p.metadata, sandbox_source_product_id:p.id, sandbox_copied_at:new Date().toISOString()}
  delete metadata.inventory_item_id
  const {result}=await createProductsWorkflow(container).run({input:{products:[{title:p.title,subtitle:p.subtitle,description:p.description,handle:p.handle,thumbnail:p.thumbnail,images:p.images.map(i=>({url:i.url})),status:ProductStatus.PUBLISHED,shipping_profile_id:profile.id,sales_channels:[{id:channel.id}],metadata,options:[{title:'Formato',values:['Libro']}],variants:p.variants.map(v=>({title:v.title,sku:v.sku,manage_inventory:false,allow_backorder:true,options:{Formato:'Libro'},prices:v.prices.filter(x=>x.currency_code==='cop'&&!x.price_list_id).map(x=>({currency_code:'cop',amount:x.amount}))}))}]}})
  products.push(result[0])
 }
 let locations=await container.resolve(Modules.STOCK_LOCATION).listStockLocations({name:'Bodega sandbox'})
 const location=locations[0] || (await createStockLocationsWorkflow(container).run({input:{locations:[{name:'Bodega sandbox',address:{address_1:'Direccion de prueba',city:'Bogota',country_code:'CO'}}]}})).result[0]
 const sets=await fulfillment.listFulfillmentSets({name:'Despachos sandbox'})
 let set=sets[0]
 if(!set){
  set=await fulfillment.createFulfillmentSets({name:'Despachos sandbox',type:'shipping',service_zones:[{name:'Colombia',geo_zones:[{country_code:'co',type:'country'}]}]})
  await link.create({[Modules.STOCK_LOCATION]:{stock_location_id:location.id},[Modules.FULFILLMENT]:{fulfillment_set_id:set.id}})
  await link.create({[Modules.STOCK_LOCATION]:{stock_location_id:location.id},[Modules.FULFILLMENT]:{fulfillment_provider_id:'manual_manual'}})
  await linkSalesChannelsToStockLocationWorkflow(container).run({input:{id:location.id,add:[channel.id]}})
 }
 let options=await fulfillment.listShippingOptions({name:'Envío sandbox Colombia'})
 const option=options[0] || (await createShippingOptionsWorkflow(container).run({input:[{name:'Envío sandbox Colombia',price_type:'flat',provider_id:'manual_manual',service_zone_id:set.service_zones[0].id,shipping_profile_id:profile.id,type:{label:'Envío nacional',description:'Simulación de envío',code:'sandbox-co'},prices:[{region_id:region.id,amount:12000}],rules:[{attribute:'enabled_in_store',value:'true',operator:'eq'},{attribute:'is_return',value:'false',operator:'eq'}]}]})).result[0]
 const chosen=await productService.listProductVariants({product_id:products.slice(0,2).map(p=>p.id)})
 const address={first_name:'Prueba',last_name:'Comprador',address_1:'Direccion de prueba',city:'Bogota',country_code:'co',postal_code:'110111'}
 const {result:cart}=await createCartWorkflow(container).run({input:{region_id:region.id,sales_channel_id:channel.id,customer_id:customer.id,email:customer.email,shipping_address:address,billing_address:address,items:chosen.map(v=>({variant_id:v.id,quantity:1}))}})
 await addShippingMethodToCartWorkflow(container).run({input:{cart_id:cart.id,options:[{id:option.id}]}})
 const {data:carts}=await container.resolve(ContainerRegistrationKeys.QUERY).graph({entity:'cart',fields:['id','total','items.*','items.tax_lines.*','items.adjustments.*','shipping_methods.*','shipping_methods.tax_lines.*','shipping_methods.adjustments.*','shipping_total'],filters:{id:cart.id}})
 const {result:collection}=await createPaymentCollectionForCartWorkflow(container).run({input:{cart_id:cart.id}})
 const session=await container.resolve(Modules.PAYMENT).createPaymentSession(collection.id,{provider_id:'pp_mercadopago_mercadopago',amount:carts[0].total,currency_code:'cop',data:{}})
 await writeFile('/tmp/purchase.json',JSON.stringify({cart_id:cart.id,customer_id:customer.id,session_id:session.id,checkout_url:session.data.checkout_url,total:carts[0].total,items:carts[0].items,catalog:products.map(p=>({id:p.id,title:p.title,handle:p.handle}))}),{mode:0o600})
 console.log('BOOKS_RESULT '+JSON.stringify({books:products.map(p=>p.title),cart_id:cart.id,session_id:session.id,total:carts[0].total,shipping_total:carts[0].shipping_total,items:carts[0].items}))
}
