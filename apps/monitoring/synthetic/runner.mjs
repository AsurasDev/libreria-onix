import http from 'node:http';
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
const origin=process.env.STORE_URL || 'https://literaria.com.co';
const product=process.env.SYNTHETIC_PRODUCT_PATH;
const isbn=process.env.SYNTHETIC_ISBN;
if(!product?.startsWith('/producto/') || !/^\d{13}$/.test(isbn || '')) throw new Error('Configure a stable public product path and ISBN');
const stateDir=process.env.STATE_DIR || '/data';
await fs.mkdir(stateDir,{recursive:true});
const storage=stateDir+'/browser-state.json';
let success=0,last=0,duration=0,step='starting';
const steps=['home','search','product','cart','quantity','cleanup'];
const server=http.createServer((req,res)=>{
 if(req.url==='/health'){res.end('ok');return;}
 if(req.url!=='/metrics'){res.statusCode=404;res.end();return;}
 res.setHeader('Content-Type','text/plain; version=0.0.4');
 res.end(`# TYPE store_synthetic_success gauge\nstore_synthetic_success ${success}\n# TYPE store_synthetic_last_run_timestamp_seconds gauge\nstore_synthetic_last_run_timestamp_seconds ${last}\n# TYPE store_synthetic_duration_seconds gauge\nstore_synthetic_duration_seconds ${duration}\n`+steps.map(s=>`store_synthetic_failed_step{step="${s}"} ${!success&&s===step?1:0}\n`).join(''));
});
server.listen(Number(process.env.PORT || 9100),'::');
async function run(){
 const start=performance.now();let browser,context,page;
 try {
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const hasState=await fs.access(storage).then(()=>true,()=>false);
  context=await browser.newContext({...(hasState?{storageState:storage}:{}),extraHTTPHeaders:{'X-Literaria-Synthetic':'1'},userAgent:'LiterariaMonitor/1.0 Chromium'});
  context.setDefaultTimeout(30000);
  page=await context.newPage();page.setDefaultNavigationTimeout(60000);
  const navigate=async path=>{const r=await page.goto(origin+path,{waitUntil:'domcontentloaded'});if(!r?.ok())throw new Error('HTTP failure');};
  step='home';await navigate('/');await page.locator('main').waitFor();
  // Clean a previous interrupted run before exercising the same dedicated cart.
  await navigate('/bolsa');
  for(let i=0;i<5 && await page.getByRole('button',{name:'Quitar',exact:true}).count();i++){
   await page.getByRole('button',{name:'Quitar',exact:true}).first().click();
   await page.locator('.bag-item').first().waitFor({state:'detached'});
  }
  step='search';await navigate('/busqueda?q='+isbn);
  await page.locator(`a[href="${product}"]`).first().waitFor();
  step='product';await navigate(product);
  const add=page.locator('.pdp__add');await add.waitFor();
  if(!/\$/.test(await add.innerText()) || !await add.isEnabled())throw new Error('Product not purchasable');
  // Verify an actual cover image if the fiche contains an image element.
  const cover=page.locator('main img').first();await cover.waitFor();
  await cover.evaluate(img=>img.decode());
  step='cart';await add.click();await page.getByText('✓ Añadido a tu bolsa',{exact:true}).waitFor();
  await navigate('/bolsa');await page.locator('.bag-item').waitFor();
  step='quantity';await page.getByRole('button',{name:'Sumar uno',exact:true}).click();
  await page.getByLabel('Cantidad',{exact:true}).filter({hasText:'2'}).waitFor();
  await page.getByRole('button',{name:'Restar uno',exact:true}).click();
  await page.getByLabel('Cantidad',{exact:true}).filter({hasText:'1'}).waitFor();
  step='cleanup';await page.getByRole('button',{name:'Quitar',exact:true}).click();
  await page.locator('.bag__empty').waitFor();
  success=1;
 } catch(err) {
  success=0;
  console.error(JSON.stringify({event:'synthetic_failed',step,error:err.name}));
  if(page)await page.screenshot({path:stateDir+'/last-failure.png',fullPage:true}).catch(()=>{});
 } finally {
  if(context){
   // Never proceed to checkout. Best-effort cleanup also runs after an assertion fails.
   if(page && step!=='home'){
    await page.goto(origin+'/bolsa',{waitUntil:'domcontentloaded',timeout:30000}).then(async()=>{
     const remove=page.getByRole('button',{name:'Quitar',exact:true});
     if(await remove.count()){await remove.first().click();await page.locator('.bag__empty').waitFor();}
    }).catch(()=>{});
   }
   await context.storageState({path:storage}).catch(()=>{});
   await fs.chmod(storage,0o600).catch(()=>{});
  }
  await browser?.close();last=Date.now()/1000;duration=(performance.now()-start)/1000;
  console.info(JSON.stringify({event:'synthetic_finished',success,step,duration}));
 }
}
async function loop(){await run();setTimeout(loop,1800000);}
loop();
