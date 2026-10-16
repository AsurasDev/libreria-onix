import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(fileURLToPath(new URL('../..',import.meta.url)));
const output=path.join(root,'.local-integration','pool',new Date().toISOString().replace(/[:.]/g,'-'));
await mkdir(output,{recursive:true});
// Fail closed: these live tests are authorized only for the local demo.
if(process.env.TEST_TARGET!=='local') throw new Error('Se requiere TEST_TARGET=local; este runner no escribe en producción.');
for(const key of ['DIRECTUS_URL','MEDUSA_BASE_URL','AKENEO_BASE_URL','ERPNEXT_URL']) {
  const host=new URL(process.env[key]??'http://missing').hostname;
  if(!['127.0.0.1','localhost','directus','medusa','akeneo','erpnext','host.docker.internal','host.lima.internal'].includes(host)) throw new Error(`${key} no es un destino local permitido`);
}
const suite=process.argv[2]??'contracts';
const suites={contracts:['contracts.test.mjs'],paths:['catalog-paths.test.mjs'],erp:['erpnext-path.test.mjs'],full:['full-chain.test.mjs'],orders:['price-orders.test.mjs'],all:['contracts.test.mjs','catalog-paths.test.mjs','erpnext-path.test.mjs','full-chain.test.mjs','price-orders.test.mjs']};
if(!suites[suite]) throw new Error('Suite desconocida');
const child=spawn(process.execPath,['--test','--test-concurrency=1','--test-reporter=tap',...suites[suite].map(f=>path.join(root,'integration-tests/pool',f))],{stdio:['ignore','pipe','pipe']});
let log='';for(const stream of [child.stdout,child.stderr]) stream.on('data',b=>{log+=b;process.stdout.write(b);});
const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
await writeFile(path.join(output,'results.tap'),log);
await writeFile(path.join(output,'summary.json'),JSON.stringify({suite,exitCode:code,finishedAt:new Date().toISOString(),scope:suites[suite], browserIncluded:false},null,2));
process.exitCode=code??1;
