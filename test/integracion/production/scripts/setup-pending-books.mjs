import {clientFromEnvironment} from '../../../../apps/catalogo-libros/src/directus-client.mjs';
process.env.DIRECTUS_EMAIL=process.env.DIRECTUS_ADMIN_EMAIL;process.env.DIRECTUS_PASSWORD=process.env.DIRECTUS_ADMIN_PASSWORD;
const c=clientFromEnvironment();await c.login();
const name='pending_books';
const definitions=[
 {field:'id',type:'uuid',schema:{is_primary_key:true},meta:{special:['uuid'],interface:'input',hidden:true,readonly:true}},
 {field:'isbn13',type:'string',schema:{max_length:13,is_nullable:false,is_unique:true},meta:{interface:'input',required:true,translations:[{language:'es-ES',translation:'ISBN'}]}},
 {field:'publisher',type:'text',meta:{interface:'input',translations:[{language:'es-ES',translation:'Editorial'}]}},
 {field:'source_metadata',type:'json',meta:{interface:'input-code',translations:[{language:'es-ES',translation:'Datos originales del catálogo del proveedor'}]}},
 {field:'source_title',type:'string',meta:{interface:'input',translations:[{language:'es-ES',translation:'Título original del proveedor'}]}},
 {field:'supplier',type:'string',meta:{interface:'input',translations:[{language:'es-ES',translation:'Proveedor de origen'}]}},
 {field:'erp_item_code',type:'string',meta:{interface:'input',translations:[{language:'es-ES',translation:'Artículo ERPNext'}]}},
 {field:'erp_import',type:'string',meta:{interface:'input',translations:[{language:'es-ES',translation:'Carga de origen'}]}},
 {field:'date_created',type:'timestamp',meta:{special:['date-created'],interface:'datetime',readonly:true,hidden:true}}
];
const collections=(await c.request('/collections')).data;
if(!collections.some(x=>x.collection===name))await c.request('/collections',{method:'POST',body:{collection:name,schema:{},meta:{icon:'playlist_add',note:'ISBN y editorial pendientes de completar en el catálogo. Origen: cargas de ERPNext.',display_template:'{{isbn13}} — {{publisher}}',translations:[{language:'es-ES',translation:'Libros pendientes'}]},fields:definitions}});
const fields=(await c.request('/fields/'+name)).data;
for(const f of definitions)if(!fields.some(x=>x.field===f.field))await c.request('/fields/'+name,{method:'POST',body:f});
const isbn=(await c.request('/fields/'+name+'/isbn13')).data;
if(!isbn.schema.is_unique||isbn.schema.is_nullable)throw new Error('ISBN must be unique and required');
const policy=(await c.request('/policies?filter[name][_eq]=ERPNext%20catalog%20bridge')).data[0];if(!policy)throw new Error('Missing bridge policy');
for(const action of ['read','create']){
 const exists=(await c.request('/permissions?'+new URLSearchParams({filter:JSON.stringify({policy:{_eq:policy.id},collection:{_eq:name},action:{_eq:action}})}))).data;
 if(!exists.length)await c.request('/permissions',{method:'POST',body:{policy:policy.id,collection:name,action,fields:['*'],permissions:null,validation:null}});
}
console.log(JSON.stringify({collection:name,uniqueISBN:true,bridgePermissions:['read','create']}));
const presets=(await c.request('/presets?'+new URLSearchParams({filter:JSON.stringify({collection:{_eq:name},user:{_null:true},role:{_null:true},bookmark:{_null:true}})}))).data;
if(!presets.length)await c.request('/presets',{method:'POST',body:{collection:name,layout:'tabular',layout_query:{tabular:{fields:['isbn13','publisher','supplier','erp_import'],sort:['isbn13']}},layout_options:{tabular:{spacing:'cozy'}}}});
