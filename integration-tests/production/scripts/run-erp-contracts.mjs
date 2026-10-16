import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
const run='ERP-PROD-'+new Date().toISOString().replace(/[^0-9]/g,'').slice(0,14);
const env={...process.env,TEST_TARGET:'production',PRODUCTION_CONTRACT_RUN:run,
 DIRECTUS_EMAIL:process.env.DIRECTUS_ADMIN_EMAIL,DIRECTUS_PASSWORD:process.env.DIRECTUS_ADMIN_PASSWORD,
 MEDUSA_BASE_URL:process.env.MEDUSA_BACKEND_URL,ERPNEXT_URL:'https://erpnext-production-4dd6.up.railway.app'};
await mkdir(`.production-integration/${run}`,{recursive:true});
const child=spawn(process.execPath,['--test','--test-reporter=tap','integration-tests/production/tests/erp-contracts.test.mjs'],{env,stdio:['ignore','pipe','pipe']});
let log='';for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{log+=b;process.stdout.write(b);});
const code=await new Promise(resolve=>child.once('exit',resolve));
await writeFile(`.production-integration/${run}/results.tap`,log);
await writeFile(`.production-integration/${run}/summary.json`,JSON.stringify({run,exitCode:code,finishedAt:new Date().toISOString()}));
process.exitCode=code??1;
