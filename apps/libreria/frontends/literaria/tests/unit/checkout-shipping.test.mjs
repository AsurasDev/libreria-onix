import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { createLoader, renderHtml, nextMocks } from '../support/load.mjs'
const h=React.createElement
const methods=[
 {id:'flat',name:'Mensajería',price_type:'flat',amount:12000,service_zone:{fulfillment_set:{type:'shipping'}}},
 {id:'calc',name:'Calculado',price_type:'calculated',service_zone:{fulfillment_set:{type:'shipping'}}},
 {id:'pickup',name:'Chapinero',price_type:'flat',amount:0,service_zone:{fulfillment_set:{type:'pickup',location:{address:{address_1:'Calle 1',address_2:'Local 2',postal_code:'11001',city:'Bogotá',country_code:'co'}}}}},
]
const cart={id:'cart',currency_code:'cop',shipping_methods:[{shipping_option_id:'flat',name:'Mensajería',amount:12000}],shipping_address:{},billing_address:{},email:'reader@example.test'}
const setup=step=>createLoader({...nextMocks,
 'next/navigation':{useSearchParams:()=>new URLSearchParams(step?{step}:{}),useRouter:()=>({push(){}}),usePathname:()=>'/checkout'},
 '@lib/data/cart':{setShippingMethod:async()=>{}},'@lib/data/fulfillment':{calculatePriceForShippingOption:async()=>({id:'calc',amount:9000})},
 '@lib/util/money':{convertToLocale:({amount,currency_code})=>`${currency_code} ${amount}`},
 '@medusajs/icons':{CheckCircleSolid:()=>h('i',null,'ok'),Loader:()=>h('i',null,'loading')},
 '@modules/checkout/components/error-message':{__esModule:true,default:({error})=>error?h('p',null,error):null},
 '@modules/common/components/radio':{__esModule:true,default:({checked})=>h('i',{'data-checked':checked})},
})('modules/checkout/components/shipping/index.tsx').default

test('delivery step separates shipping and pickup methods with flat and loading prices',async()=>{
 const Shipping=setup('delivery');const html=await renderHtml(h(Shipping,{cart,availableShippingMethods:methods}))
 assert.match(html,/Método de envío/);assert.match(html,/Recoger tu pedido/);assert.match(html,/Mensajería/);assert.match(html,/cop 12000/);assert.match(html,/loading/)
 assert.match(html,/Continuar al pago/);assert.doesNotMatch(html,/Elige una tienda cercana/)
})
test('completed delivery step summarizes the selected method and offers editing',async()=>{
 const Shipping=setup('payment');const html=await renderHtml(h(Shipping,{cart,availableShippingMethods:methods}))
 assert.match(html,/Editar/);assert.match(html,/Método/);assert.match(html,/Mensajería/);assert.match(html,/cop 12000/);assert.match(html,/ok/)
})
