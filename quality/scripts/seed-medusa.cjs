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
 const key=await db('api_key').where({type:'publishable'}).whereNull('revoked_at').first('id')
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
 const customers=container.resolve(Modules.CUSTOMER)
 let [customer]=await customers.listCustomers({email:'buyer@example.com'})
 if(!customer)customer=await customers.createCustomers({email:'buyer@example.com',first_name:'Comprador',last_name:'Local',has_account:true})
 const token=generateJwtToken({actor_id:customer.id,actor_type:'customer',auth_identity_id:'quality-local-fixture',app_metadata:{customer_id:customer.id}},{secret:process.env.JWT_SECRET,expiresIn:'8h'})
 const {data:regions}=await query.graph({entity:'region',fields:['id','currency_code'],filters:{currency_code:'cop'}})
 fs.writeFileSync('/runtime/fixture.json',JSON.stringify({books,publishable_key:'pk_'+'0'.repeat(64),region_id:regions[0].id,customer_id:customer.id,customer_token:token},null,2),{mode:0o600})
 console.log(`Medusa: ${books.length} productos y comprador local preparados`)
}
