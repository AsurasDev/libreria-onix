import {readFile,writeFile} from 'node:fs/promises';
import {clientFromEnvironment} from '../../../../apps/catalogo-libros/src/directus-client.mjs';
import {collections} from '../../../../apps/catalogo-libros/src/schema.mjs';
process.env.DIRECTUS_EMAIL=process.env.DIRECTUS_ADMIN_EMAIL;
process.env.DIRECTUS_PASSWORD=process.env.DIRECTUS_ADMIN_PASSWORD;
const client=clientFromEnvironment();await client.login();
const statePath=new URL('../../../.production-integration/erpnext-secrets.json',import.meta.url);
const state=JSON.parse(await readFile(statePath,'utf8'));
const previous=await client.request('/fields/books');
await writeFile(new URL('../../../.production-integration/erp-schema-before.json',import.meta.url),JSON.stringify(previous,null,2),{mode:0o600,flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});
for(const field of ['title','product_form']) {
 const current=previous.data.find(f=>f.field===field);
 await client.request(`/fields/books/${field}`,{method:'PATCH',body:{schema:{is_nullable:true},meta:{...current.meta,required:false}}});
}
if(!previous.data.some(f=>f.field==='catalog_status')) {
 const definition=collections.find(c=>c.collection==='books').fields.find(f=>f.field==='catalog_status');
 await client.request('/fields/books',{method:'POST',body:definition});
}
async function ensure(collection,filter,body) {
 const {data}=await client.request('/'+collection+'?'+new URLSearchParams({filter:JSON.stringify(filter)}));
 if(data.length)return data[0];
 return (await client.request('/'+collection,{method:'POST',body})).data;
}
const role=await ensure('roles',{name:{_eq:'ERPNext catalog bridge'}},{name:'ERPNext catalog bridge'});
const policy=await ensure('policies',{name:{_eq:'ERPNext catalog bridge'}},{name:'ERPNext catalog bridge',admin_access:false,app_access:false});
await ensure('access',{role:{_eq:role.id},policy:{_eq:policy.id}},{role:role.id,policy:policy.id});
for(const action of ['read','create'])await ensure('permissions',{policy:{_eq:policy.id},collection:{_eq:'books'},action:{_eq:action}},
 {policy:policy.id,collection:'books',action,fields:['*'],permissions:null,validation:null});
await ensure('users',{email:{_eq:'erpnext-bridge@example.com'}},{email:'erpnext-bridge@example.com',password:state.DIRECTUS_BRIDGE_PASSWORD,role:role.id,status:'active',first_name:'ERPNext bridge'});
console.log(JSON.stringify({ok:true,draftSchema:true,bridgeRole:role.id}));
