import fs from 'node:fs';import crypto from 'node:crypto';
import {clientFromEnvironment} from '../../../../apps/catalogo-libros/src/directus-client.mjs';
process.env.DIRECTUS_EMAIL=process.env.DIRECTUS_ADMIN_EMAIL;process.env.DIRECTUS_PASSWORD=process.env.DIRECTUS_ADMIN_PASSWORD;
const c=clientFromEnvironment();await c.login();
const f=(field,type,label,extra={})=>({field,type,meta:{interface:type==='boolean'?'boolean':type==='json'?'input-code':'input',translations:[{language:'es-ES',translation:label}],...extra.meta},schema:extra.schema||{}});
const id={field:'id',type:'uuid',schema:{is_primary_key:true},meta:{special:['uuid'],hidden:true}};
const states=['pending','processing','completed','error','interrupted'];const labels=['Pendiente','Procesando','Completado','Error','Interrumpido'];
const status=(name='status')=>f(name,'string','Estado',{schema:{default_value:'pending'},meta:{interface:'select-dropdown',options:{choices:states.map((value,i)=>({value,text:labels[i]}))},display:'labels',display_options:{choices:states.map((value,i)=>({value,text:labels[i]}))}}});
async function schema(name,label,fields){
 const all=(await c.request('/collections')).data;
 if(!all.some(x=>x.collection===name))await c.request('/collections',{method:'POST',body:{collection:name,schema:{},meta:{icon:'manage_search',translations:[{language:'es-ES',translation:label}]},fields:[id,...fields]}});
 else {const current=(await c.request('/fields/'+name)).data;for(const field of fields)if(!current.some(x=>x.field===field.field))await c.request('/fields/'+name,{method:'POST',body:field});}
}
await schema('publisher_extractors','Extractores por editorial',[
 f('publisher_text','string','Editorial en texto',{schema:{is_unique:true,is_nullable:false},meta:{required:true}}),
 f('script_key','string','Extractor Python',{schema:{is_nullable:false},meta:{required:true,interface:'select-dropdown',options:{choices:[{text:'Anagrama · Scrapy v1',value:'anagrama_v1'},{text:'Libros del Asteroide · Scrapy v1',value:'asteroide_v1'},{text:'Periférica · Scrapy v1',value:'periferica_v1'},{text:'Acantilado · Scrapy v1',value:'acantilado_v1'},{text:'Impedimenta · Scrapy v1',value:'impedimenta_v1'},{text:'Seix Barral · Scrapy v1',value:'seix_barral_v1'}]}}}),
 f('enabled','boolean','Activado',{schema:{default_value:false}}),f('homepage','string','Web de la editorial'),f('notes','text','Descripción')]);
await schema('pending_books','Libros pendientes',[
 f('source_title','string','Título original del proveedor'),f('source_metadata','json','Datos originales del catálogo del proveedor'),status('extraction_status'),f('attempt_count','integer','Intentos',{schema:{default_value:0}}),f('run_id','uuid','Ejecución actual'),
 f('started_at','timestamp','Inicio'),f('heartbeat_at','timestamp','Última señal'),f('finished_at','timestamp','Fin'),f('result_message','text','Resultado o motivo'),
 f('source_url','text','Ficha de origen'),f('book_id','uuid','Libro ONIX',{meta:{interface:'select-dropdown-m2o',special:['m2o']}}),f('extracted_data','json','Datos extraídos')]);
await schema('book_extraction_runs','Historial de extracción',[
 f('pending_id','uuid','Carga pendiente'),f('isbn13','string','ISBN'),f('publisher','string','Editorial'),f('script_key','string','Extractor'),status(),
 f('started_at','timestamp','Inicio'),f('finished_at','timestamp','Fin'),f('message','text','Resultado'),f('source_url','text','Fuente'),f('book_id','uuid','Libro ONIX'),f('extracted_data','json','Datos de origen')]);
const relations=(await c.request('/relations')).data;
if(!relations.some(r=>r.collection==='pending_books'&&r.field==='book_id'))await c.request('/relations',{method:'POST',body:{collection:'pending_books',field:'book_id',related_collection:'books',schema:{on_delete:'SET NULL'},meta:{many_collection:'pending_books',many_field:'book_id',one_collection:'books'}}});
for(const publisher_text of ['ANAGRAMA','EDITORIAL ANAGRAMA']){
 const existing=(await c.request('/items/publisher_extractors?'+new URLSearchParams({filter:JSON.stringify({publisher_text:{_eq:publisher_text}})}))).data;
 if(!existing.length)await c.request('/items/publisher_extractors',{method:'POST',body:{publisher_text,script_key:'anagrama_v1',enabled:false,homepage:'https://www.anagrama-ed.es/',notes:'Python + Scrapy. Busca ISBN exacto y completa ONIX. La publicación en tienda requiere metadatos aprobados, precio y disponibilidad de ERPNext. El código está desplegado en Publisher-Enrichment.'}});
}
const asteroide=(await c.request('/items/publisher_extractors?'+new URLSearchParams({filter:JSON.stringify({publisher_text:{_eq:'LIBROS DEL ASTEROIDE'}})}))).data;
if(!asteroide.length)await c.request('/items/publisher_extractors',{method:'POST',body:{publisher_text:'LIBROS DEL ASTEROIDE',script_key:'asteroide_v1',enabled:false,homepage:'https://www.librosdelasteroide.com/',notes:'Catálogo público y verificación del ISBN en la pestaña Papel. Requiere título original de Celesa. Conserva precios y disponibilidad en ERPNext.'}});
const periferica=(await c.request('/items/publisher_extractors?'+new URLSearchParams({filter:JSON.stringify({publisher_text:{_eq:'PERIFERICA'}})}))).data;
if(!periferica.length)await c.request('/items/publisher_extractors',{method:'POST',body:{publisher_text:'PERIFERICA',script_key:'periferica_v1',enabled:false,homepage:'https://www.editorialperiferica.com/',notes:'Busca título en la web oficial y verifica el ISBN de la edición impresa. Recupera sinopsis, portada, autores, perfiles, traducción y ficha técnica; conserva los datos curados y condiciones de ERPNext.'}});
const scriptField=(await c.request('/fields/publisher_extractors/script_key')).data;
await c.request('/fields/publisher_extractors/script_key',{method:'PATCH',body:{meta:{...scriptField.meta,options:{choices:[{text:'Anagrama · Scrapy v1',value:'anagrama_v1'},{text:'Libros del Asteroide · Scrapy v1',value:'asteroide_v1'},{text:'Periférica · Scrapy v1',value:'periferica_v1'},{text:'Acantilado · Scrapy v1',value:'acantilado_v1'},{text:'Impedimenta · Scrapy v1',value:'impedimenta_v1'},{text:'Seix Barral · Scrapy v1',value:'seix_barral_v1'}]}}}});
async function ensure(collection,filter,body){const rows=(await c.request('/'+collection+'?'+new URLSearchParams({filter:JSON.stringify(filter)}))).data;return rows[0]||(await c.request('/'+collection,{method:'POST',body})).data;}
const role=await ensure('roles',{name:{_eq:'Publisher enrichment worker'}},{name:'Publisher enrichment worker'});
const policy=await ensure('policies',{name:{_eq:'Publisher enrichment worker'}},{name:'Publisher enrichment worker',admin_access:false,app_access:false});
await ensure('access',{role:{_eq:role.id},policy:{_eq:policy.id}},{role:role.id,policy:policy.id});
const scopes={directus_files:['read','create'],publisher_extractors:['read'],pending_books:['read','update'],book_extraction_runs:['read','create','update']};
for(const name of ['books','contributors','organizations','book_contributors','book_organizations','book_identifiers','book_values','text_contents','supporting_resources','series','book_series'])scopes[name]=['read','create','update'];
for(const [collection,actions] of Object.entries(scopes))for(const action of actions)await ensure('permissions',{policy:{_eq:policy.id},collection:{_eq:collection},action:{_eq:action}},{policy:policy.id,collection,action,fields:['*'],permissions:null,validation:null});
const path='.production-integration/publisher-enrichment.json';
const state=fs.existsSync(path)?JSON.parse(fs.readFileSync(path)): {DIRECTUS_TOKEN:crypto.randomBytes(32).toString('hex')};
fs.writeFileSync(path,JSON.stringify(state,null,2),{mode:0o600});fs.chmodSync(path,0o600);
await ensure('users',{email:{_eq:'publisher-enrichment@example.com'}},{email:'publisher-enrichment@example.com',first_name:'Extracción editorial',role:role.id,status:'active',token:state.DIRECTUS_TOKEN});
for(const [collection,fields] of [['pending_books',['isbn13','publisher','extraction_status','result_message','book_id']],['publisher_extractors',['publisher_text','script_key','enabled']],['book_extraction_runs',['isbn13','publisher','status','started_at','message']]]){
 const p=(await c.request('/presets?'+new URLSearchParams({filter:JSON.stringify({collection:{_eq:collection},user:{_null:true},role:{_null:true},bookmark:{_null:true}})}))).data;
 const body={collection,layout:'tabular',layout_query:{tabular:{fields,sort:[collection==='book_extraction_runs'?'-started_at':fields[0]]}}};
 await c.request('/presets'+(p[0]?'/'+p[0].id:''),{method:p[0]?'PATCH':'POST',body});
}

const acantilado=(await c.request('/items/publisher_extractors?'+new URLSearchParams({filter:JSON.stringify({publisher_text:{_eq:'ACANTILADO -'}})}))).data;
if(!acantilado.length)await c.request('/items/publisher_extractors',{method:'POST',body:{publisher_text:'ACANTILADO -',script_key:'acantilado_v1',enabled:false,homepage:'https://www.acantilado.es/',notes:'Busca ISBN físico en la web oficial. Fecha de primera edición solo desde extracto oficial con el mismo ISBN. Conserva condiciones de ERPNext y datos curados.'}});

const impedimenta=(await c.request('/items/publisher_extractors?'+new URLSearchParams({filter:JSON.stringify({publisher_text:{_eq:'IMPEDIMENTA'}})}))).data;
if(!impedimenta.length)await c.request('/items/publisher_extractors',{method:'POST',body:{publisher_text:'IMPEDIMENTA',script_key:'impedimenta_v1',enabled:false,homepage:'https://impedimenta.es/',notes:'Busca título en catálogo oficial y verifica ISBN impreso. Completa perfiles y ficha; fecha de edición de Celesa como fuente explícita cuando no figura en la web.'}});
const seix=(await c.request('/items/publisher_extractors?'+new URLSearchParams({filter:JSON.stringify({publisher_text:{_eq:'SEIX BARRAL'}})}))).data;
if(!seix.length)await c.request('/items/publisher_extractors',{method:'POST',body:{publisher_text:'SEIX BARRAL',script_key:'seix_barral_v1',enabled:false,homepage:'https://www.planetadelibros.com/editorial/seix-barral/9',notes:'Índice del catálogo público oficial, sin usar el buscador restringido. Verifica ISBN físico y editorial, recupera sinopsis completa y perfiles. Usa fecha bibliográfica de la ficha oficial.'}});
console.log(JSON.stringify({schema:true,mappings:7,workerPolicy:policy.id,enabled:false}));
