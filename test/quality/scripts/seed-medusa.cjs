const fs=require('node:fs')
const serverRequire=require('node:module').createRequire('/server/package.json')
const {Modules,ContainerRegistrationKeys,generateJwtToken}=serverRequire('@medusajs/framework/utils')
const {createProductsWorkflow,updateProductsWorkflow}=serverRequire('@medusajs/medusa/core-flows')
const slug=value=>value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
exports.default=async function({container}){
 if(process.env.QUALITY_TEST_ENV!=='docker-local-only'||new URL(process.env.DATABASE_URL).hostname!=='medusa-db')throw Error('Fixture permitida únicamente en Docker quality')
 const service=container.resolve(Modules.PRODUCT),query=container.resolve(ContainerRegistrationKeys.QUERY)
 const store=(await container.resolve(Modules.STORE).listStores())[0]
 const [profile]=await container.resolve(Modules.FULFILLMENT).listShippingProfiles({type:'default'})
 const db=container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
 const key=await db('api_key').where({type:'publishable'}).whereNot({title:'Segundazo Libros'}).whereNull('revoked_at').first('id')
 await db('api_key').where({id:key.id}).update({token:'pk_'+'0'.repeat(64),redacted:'pk_quality_local'})
 const category=async(name,handle,parent,metadata={})=>{
  let [row]=await service.listProductCategories({handle})
  if(!row)row=await service.createProductCategories({name,handle,is_active:true,is_internal:false,...(parent?{parent_category_id:parent}:{}),metadata})
  else if(Object.keys(metadata).length)row=await service.updateProductCategories(row.id,{metadata})
  return row
 }
 const authors=await category('Autores','autores'),publishers=await category('Editoriales','editoriales')
 let [tag]=await service.listProductTags({value:'destacado-home'})
 if(!tag)tag=await service.createProductTags({value:'destacado-home'})
 const channels=container.resolve(Modules.SALES_CHANNEL)
 let [usedChannel]=await channels.listSalesChannels({id:'sc_quality_segundazo'})
 if(!usedChannel)usedChannel=await channels.createSalesChannels({id:'sc_quality_segundazo',name:'Segundazo Libros'})
 const {linkSalesChannelsToStockLocationWorkflow,createApiKeysWorkflow,linkSalesChannelsToApiKeyWorkflow}=serverRequire('@medusajs/medusa/core-flows')
 const {data:[location]}=await query.graph({entity:'stock_location',fields:['id','sales_channels.id'],filters:{name:'warehouse-co'}})
 if(!location.sales_channels.some(c=>c.id===usedChannel.id))await linkSalesChannelsToStockLocationWorkflow(container).run({input:{id:location.id,add:[usedChannel.id]}})
 const {data:usedKeys}=await query.graph({entity:'api_key',fields:['id','title','sales_channels.id'],filters:{type:'publishable'}})
 let usedKey=usedKeys.find(k=>k.title==='Segundazo Libros')
 if(!usedKey){const {result}=await createApiKeysWorkflow(container).run({input:{api_keys:[{title:'Segundazo Libros',type:'publishable',created_by:''}]}});usedKey=result[0]}
 if(!usedKey.sales_channels?.some(c=>c.id===usedChannel.id))await linkSalesChannelsToApiKeyWorkflow(container).run({input:{id:usedKey.id,add:[usedChannel.id]}})
 await db('api_key').where({id:usedKey.id}).update({token:'pk_'+'1'.repeat(64),redacted:'pk_quality_segundazo'})
 const source=JSON.parse(fs.readFileSync('/runtime/source.json'))
 const books=[]
 for(const [i,b] of source.entries()){
  const author=await category(b.author,slug(b.author),authors.id,{country:'Colombia',bio:b.bio,image:b.author_image})
  const publisher=await category(b.publisher,slug(b.publisher),publishers.id,{city:'Bogotá',logo:b.publisher_logo})
  const handle=b.isbn13
  let [p]=await service.listProducts({handle},{relations:['variants']})
  if(!p){
   const {result}=await createProductsWorkflow(container).run({input:{products:[{
    title:b.title,subtitle:b.subtitle,handle,status:'published',description:b.description,thumbnail:b.cover,
    shipping_profile_id:profile.id,sales_channels:[{id:store.default_sales_channel_id}],
    categories:[{id:author.id},{id:publisher.id}],tags:i===0?[{id:tag.id}]:[],
    metadata:{color:'#3F5A4A',fg:'#F5F1E8',quality_fixture:true,catalog_sync_status:'ready',directus_book_id:b.id,isbn:b.isbn13,author:b.author,publisher:b.publisher,year:2026,pages:b.page_count,genre:'Ficción',collection_slug:'ficcion',format:'Libro impreso',lang:'Español',country:'Colombia',erpnext_supply_origin:'import',erpnext_lead_days:15},
    options:[{title:'Formato',values:['Impreso']}],
    variants:[{title:'Impreso',sku:b.isbn13,manage_inventory:false,allow_backorder:true,options:{Formato:'Impreso'},prices:[{currency_code:'cop',amount:b.price}]}]
   }]}});p=result[0]
  }
  if(p.metadata?.color!=='#3F5A4A'||p.thumbnail!==b.cover)await updateProductsWorkflow(container).run({input:{selector:{id:p.id},update:{thumbnail:b.cover,metadata:{...p.metadata,color:'#3F5A4A',fg:'#F5F1E8'}}}})
  const {data:[full]}=await query.graph({entity:'product',fields:['id','title','handle','variants.id'],filters:{id:p.id}})
  books.push({...b,product_id:p.id,variant_id:full.variants[0].id,author_slug:slug(b.author),publisher_slug:slug(b.publisher)})
 }
 // Explicitly distinct inaccessible records exercise storefront visibility rules.
 for(const [handle,status,ready,price] of [['quality-draft','draft','ready',1000],['quality-incomplete','published','awaiting_sources',1000],['quality-unpriced','published','ready',0]]){
  if(!(await service.listProducts({handle})).length)await createProductsWorkflow(container).run({input:{products:[{title:handle,handle,status,shipping_profile_id:profile.id,sales_channels:[{id:store.default_sales_channel_id}],metadata:{catalog_sync_status:ready,quality_fixture:true},options:[{title:'Default',values:['Default']}],variants:[{title:'Default',manage_inventory:false,options:{Default:'Default'},prices:price?[{currency_code:'cop',amount:price}]:[]}]}]}})
 }
 // Wishlist origins: an imported book (also sold by Segundazo, where interest is off) and one with a real local offer.
 if(!location.sales_channels.some(c=>c.id===store.default_sales_channel_id))await linkSalesChannelsToStockLocationWorkflow(container).run({input:{id:location.id,add:[store.default_sales_channel_id]}})
 const originBook=(isbn,title,supply)=>({title,handle:isbn,status:'published',description:'Libro de pruebas para guardados e interés de importación.',
  shipping_profile_id:profile.id,metadata:{color:'#3F5A4A',fg:'#F5F1E8',quality_fixture:true,catalog_sync_status:'ready',isbn,author:'Autora de Pruebas',publisher:'Editorial de Pruebas',
   year:2026,pages:120,genre:'Ficción',collection_slug:'ficcion',format:'Libro impreso',lang:'Español',country:'Colombia',erpnext_supply_origin:supply,erpnext_lead_days:supply==='import'?15:1}})
 const importIsbn='9789589990018',localIsbn='9789589990025',localSku='literaria-local-'+localIsbn
 let [importProduct]=await service.listProducts({handle:importIsbn})
 if(!importProduct){
  const {result}=await createProductsWorkflow(container).run({input:{products:[{...originBook(importIsbn,'Mapa de los importados','import'),
   sales_channels:[{id:store.default_sales_channel_id},{id:usedChannel.id}],options:[{title:'Formato',values:['Impreso']}],
   variants:[{title:'Impreso',sku:importIsbn,manage_inventory:false,allow_backorder:true,options:{Formato:'Impreso'},prices:[{currency_code:'cop',amount:52000}]}]}]}});importProduct=result[0]
 }
 // Same records the ERP local-supply reconciler writes, created here so the fixture never waits on an event.
 const inventory=container.resolve(Modules.INVENTORY)
 let [localItem]=await inventory.listInventoryItems({sku:localSku})
 if(!localItem)localItem=await inventory.createInventoryItems({sku:localSku,title:'Inventario local '+localIsbn,requires_shipping:true,metadata:{
  isbn:localIsbn,supply_type:'local',bookstore_id:'literaria',book_condition:'new',erpnext_item_code:'QUALITY-LOCAL-1',erpnext_warehouse:'Stores - QA',
  erpnext_local_location_id:location.id,erpnext_stocked_quantity:5,erpnext_local_price_cop:41000,erpnext_local_approval:'quality-approved'}})
 if(!(await inventory.listInventoryLevels({inventory_item_id:localItem.id,location_id:location.id})).length)await inventory.createInventoryLevels([{inventory_item_id:localItem.id,location_id:location.id,stocked_quantity:5}])
 let [localProduct]=await service.listProducts({handle:localIsbn})
 if(!localProduct){
  const {result}=await createProductsWorkflow(container).run({input:{products:[{...originBook(localIsbn,'Cuaderno del estante local','domestic'),
   sales_channels:[{id:store.default_sales_channel_id}],options:[{title:'Formato',values:['Impreso','Inventario local']}],
   variants:[{title:'Impreso',sku:localIsbn,manage_inventory:false,allow_backorder:true,options:{Formato:'Impreso'},prices:[{currency_code:'cop',amount:45000}]},
    {title:'Inventario local',sku:localSku,manage_inventory:true,allow_backorder:false,options:{Formato:'Inventario local'},prices:[{currency_code:'cop',amount:41000}],
     inventory_items:[{inventory_item_id:localItem.id,required_quantity:1}],
     metadata:{bookstore_id:'literaria',book_condition:'new',isbn:localIsbn,supply_type:'local',erpnext_item_code:'QUALITY-LOCAL-1',erpnext_warehouse:'Stores - QA',
      erpnext_local_approval:'quality-approved',delivery_bogota_business_days:1,delivery_colombia_business_days:5,inventory_item_id:localItem.id}}]}]}});localProduct=result[0]
 }
 const originFixture=async(product)=>{
  const {data:[full]}=await query.graph({entity:'product',fields:['id','title','handle','variants.id','variants.sku','variants.inventory_items.inventory.id'],filters:{id:product.id}})
  const base=full.variants.find(v=>v.sku===full.handle),local=full.variants.find(v=>v.sku===localSku)
  if(local&&local.inventory_items?.[0]?.inventory?.id!==localItem.id)throw Error('La variante local de pruebas no está enlazada a su inventario')
  return {product_id:full.id,title:full.title,isbn13:full.handle,variant_id:base.id,...(local?{local_variant_id:local.id}:{})}
 }
 const importBook=await originFixture(importProduct),localBook=await originFixture(localProduct)
 if(!localBook.local_variant_id)throw Error('Falta la oferta local del libro de pruebas')
 const customers=container.resolve(Modules.CUSTOMER)
 let [customer]=await customers.listCustomers({email:'buyer@example.com'})
 if(!customer)customer=await customers.createCustomers({email:'buyer@example.com',first_name:'Comprador',last_name:'Local',has_account:true})
 let [otherCustomer]=await customers.listCustomers({email:'wishlist-other@example.com'})
 if(!otherCustomer)otherCustomer=await customers.createCustomers({email:'wishlist-other@example.com',has_account:true})
 const otherToken=generateJwtToken({actor_id:otherCustomer.id,actor_type:'customer',auth_identity_id:'quality-wishlist-fixture',app_metadata:{customer_id:otherCustomer.id}},{secret:process.env.JWT_SECRET,expiresIn:'8h'})
 const token=generateJwtToken({actor_id:customer.id,actor_type:'customer',auth_identity_id:'quality-local-fixture',app_metadata:{customer_id:customer.id}},{secret:process.env.JWT_SECRET,expiresIn:'8h'})
 const {data:regions}=await query.graph({entity:'region',fields:['id','currency_code'],filters:{currency_code:'cop'}})
 fs.writeFileSync('/runtime/fixture.json',JSON.stringify({books,publishable_key:'pk_'+'0'.repeat(64),region_id:regions[0].id,customer_id:customer.id,customer_token:token,other_customer_token:otherToken,
  import_book:importBook,local_book:localBook,segundazo_publishable_key:'pk_'+'1'.repeat(64)},null,2),{mode:0o600})
 console.log(`Medusa: ${books.length} productos, libros importado y local, y comprador local preparados`)
}
