import {createRequire} from 'node:module'
import {writeFile} from 'node:fs/promises'
const require=createRequire('/app/package.json')
const {DirectusClient}=await import('/app/src/directus-client.mjs')
const {seedSampleData}=await import('/app/src/sample-data.mjs')
const {canonicalBooks}=await import('/app/src/catalog-fixtures.mjs')
const client=new DirectusClient({url:'http://directus:8055',email:'admin@example.com',password:'Quality-Directus-local-2026!'})
await client.login()
// Local-only static reader token. No production secrets are loaded.
const {data:me}=await client.request('/users/me?fields=id')
await client.request('/users/'+me.id,{method:'PATCH',body:{token:'quality-directus-token-local-only'}})
await seedSampleData(client)
const params=new URLSearchParams({fields:'id,title,isbn13,subtitle,page_count',sort:'isbn13',limit:'100','filter[isbn13][_in]':canonicalBooks.map(b=>b.isbn13).join(',')})
const {data:books}=await client.request('/items/books?'+params)
const result=[]
for(const [index,book] of books.entries()){
 const {data:resources}=await client.request('/items/supporting_resources?'+new URLSearchParams({'filter[book_id][_eq]':book.id,fields:'id,resource_url,content_type,file_id'}))
 const {data:contributors}=await client.request('/items/book_contributors?'+new URLSearchParams({'filter[book_id][_eq]':book.id,fields:'contributor_id.display_name,contributor_id.image_file,biography'}))
 const {data:organizations}=await client.request('/items/book_organizations?'+new URLSearchParams({'filter[book_id][_eq]':book.id,fields:'organization_id.name,organization_id.logo_file'}))
 const author=contributors[0]?.contributor_id,publisher=organizations[0]?.organization_id
 const cover=resources.find(r=>r.content_type==='01')
 // The native manual-catalog contract checks four distinct supporting files.
 // Link the real party files as ONIX resources as well as their party records.
 for(const [type,file,caption] of [['04',author?.image_file,'Foto del autor'],['09',publisher?.logo_file,'Logo editorial']]){
  const existing=resources.find(r=>r.content_type===type)
  if(file)await client.request('/items/supporting_resources'+(existing?'/'+existing.id:''),{method:existing?'PATCH':'POST',body:{book_id:book.id,file_id:file,content_type:type,resource_mode:'03',resource_format:'02',file_format:'D502',content_audience:'00',caption,resource_url:'https://storefront-tls:8443/assets/'+file}})
 }
 await client.request('/items/books/'+book.id,{method:'PATCH',body:{catalog_status:'published',content:'Contenido original de pruebas.\n'.repeat(90)+'La brújula de tinta señala la biblioteca.\n'+ 'Párrafo de cierre.\n'.repeat(90)}})
 const old=await client.request('/items/text_contents?'+new URLSearchParams({'filter[book_id][_eq]':book.id,'filter[text_type][_eq]':'14',fields:'id'}))
 if(!old.data.length)for(const [i,quote] of ['Cada libro abre una puerta de prueba.','Una frase permanece después de cerrar el libro.'].entries())await client.request('/items/text_contents',{method:'POST',body:{book_id:book.id,text_type:'14',content_audience:'03',language_code:'spa',content:`<p>${quote}</p>`,sequence_number:i+1}})
 const videos=await client.request('/items/supporting_resources?'+new URLSearchParams({'filter[book_id][_eq]':book.id,'filter[resource_mode][_eq]':'05',fields:'id'}))
 if(!videos.data.length)await client.request('/items/supporting_resources',{method:'POST',body:{book_id:book.id,resource_mode:'05',content_type:'11',resource_format:'01',content_audience:'03',caption:'Video de demostración',resource_url:'https://www.youtube.com/watch?v=SjD6C5AUEvo'}})
 result.push({...book,author:author?.display_name??'',author_image:author?.image_file?'https://storefront-tls:8443/assets/'+author.image_file:null,bio:contributors[0]?.biography??'',publisher:publisher?.name??'',publisher_logo:publisher?.logo_file?'https://storefront-tls:8443/assets/'+publisher.logo_file:null,cover:'https://storefront-tls:8443/assets/'+cover.file_id,price:56000+index*1000,description:index===4?'Texto técnico para detectar cargas innecesarias. '.repeat(10000):'Relato original del catálogo de pruebas. Una historia sobre libros, ciudades y memoria.'})
}
await writeFile('/runtime/source.json',JSON.stringify(result,null,2))
console.log(`Directus: ${result.length} libros de prueba preparados`)
