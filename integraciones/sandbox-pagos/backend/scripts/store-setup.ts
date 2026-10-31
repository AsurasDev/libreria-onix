import { Modules } from '@medusajs/framework/utils'
import {createApiKeysWorkflow,linkSalesChannelsToApiKeyWorkflow,updateStoresWorkflow,createStoresWorkflow} from '@medusajs/medusa/core-flows'
import {readFile,writeFile} from 'node:fs/promises'
import jwt from 'jsonwebtoken'
export default async function({container}) {
 const purchase=JSON.parse(await readFile('/tmp/purchase.json','utf8'))
 const cart=await container.resolve(Modules.CART).retrieveCart(purchase.cart_id)
 const {result:keys}=await createApiKeysWorkflow(container).run({input:{api_keys:[{title:'Sandbox storefront',type:'publishable',created_by:''}]}})
 await linkSalesChannelsToApiKeyWorkflow(container).run({input:{id:keys[0].id,add:[cart.sales_channel_id]}})
 const store={name:'Libreria sandbox',supported_currencies:[{currency_code:'cop',is_default:true}],default_sales_channel_id:cart.sales_channel_id}
 const stores=await container.resolve(Modules.STORE).listStores()
 if(stores[0]) await updateStoresWorkflow(container).run({input:{selector:{id:stores[0].id},update:store}})
 else await createStoresWorkflow(container).run({input:{stores:[store]}})
 const auth=container.resolve(Modules.AUTH)
 const registered=await auth.register('emailpass',{body:{email:'mp-sandbox@example.com',password:process.env.SANDBOX_CUSTOMER_PASSWORD}} as any)
 if(!registered.success || !registered.authIdentity) throw Error('Sandbox customer registration failed')
 await auth.updateAuthIdentities({id:registered.authIdentity.id,app_metadata:{customer_id:purchase.customer_id}})
 const token=jwt.sign({actor_id:purchase.customer_id,actor_type:'customer',auth_identity_id:registered.authIdentity.id,app_metadata:{customer_id:purchase.customer_id}},process.env.JWT_SECRET,{expiresIn:'2h'})
 await writeFile('/tmp/storefront.env',`NEXT_PUBLIC_MEDUSA_BACKEND_URL=https://mp-sandbox-backend-mercadopago-sandbox.up.railway.app\nNEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=${keys[0].token}\nNEXT_PUBLIC_BASE_URL=https://mp-sandbox-storefront-mercadopago-sandbox.up.railway.app\n`,{mode:0o600})
 await writeFile('/tmp/customer-token',token,{mode:0o600})
 console.log('Tienda de pruebas configurada')
}
