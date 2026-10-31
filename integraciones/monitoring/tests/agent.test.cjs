const {test}=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {spawn}=require('node:child_process');
const path=require('node:path');
const {route}=require('../agent/routes.cjs');
test('route labels stay bounded and discard identifiers and queries',()=>{
 for(let i=0;i<1000;i++) {
  assert.equal(route(`/store/carts/cart_${i}/line-items/item_${i}?email=a@b.c`,'medusa'),'cart');
  assert.equal(route(`/producto/book-${i}?token=secret`,'storefront'),'product');
  assert.equal(route(`/unknown-${i}`,'storefront'),'other');
 }
});
test('real HTTP responses export cumulative OTLP histograms, errors, aborts and safe RUM',async t=>{
 const batches=[];
 const collector=http.createServer((req,res)=>{
  let body='';req.on('data',x=>body+=x);req.on('end',()=>{batches.push(JSON.parse(body));res.setHeader('content-type','application/json');res.end('{}');});
 });
 await new Promise(r=>collector.listen(0,'127.0.0.1',r));
 t.after(()=>new Promise(r=>collector.close(r)));
 const script=`const http=require('node:http'); const s=http.createServer((q,r)=>{if(q.url==='/abort'){r.destroy();return;}setTimeout(()=>{r.statusCode=q.url.includes('fail')?503:200;r.end('ok')},30)});s.listen(0,'127.0.0.1',()=>console.log('PORT='+s.address().port));`;
 const child=spawn(process.execPath,['--require',path.resolve(__dirname,'../agent/dist/preload.cjs'),'-e',script],{env:{...process.env,STORE_TELEMETRY_ENABLED:'true',STORE_TELEMETRY_ORIGIN:'https://literaria.com.co',OTEL_SERVICE_NAME:'storefront',OTEL_EXPORTER_OTLP_METRICS_ENDPOINT:`http://127.0.0.1:${collector.address().port}/v1/metrics`,OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE:'cumulative'},stdio:['ignore','pipe','pipe']});
 t.after(()=>child.kill());
 let err='';child.stderr.on('data',x=>err+=x);
 const port=await new Promise((resolve,reject)=>{let text=''; const timeout=setTimeout(()=>reject(new Error(err||text)),10000);child.stdout.on('data',x=>{text+=x;const m=text.match(/PORT=(\d+)/);if(m){clearTimeout(timeout);resolve(+m[1]);}});child.on('exit',code=>{clearTimeout(timeout);reject(new Error(`child exited ${code} ${err}`));});});
 const base=`http://127.0.0.1:${port}`;
 await fetch(base+'/producto/example?email=private');await fetch(base+'/fail');
 await fetch(base+'/catalogo',{headers:{'x-literaria-synthetic':'1'}});
 await fetch(base+'/abort').catch(()=>{});
 const post=(payload,origin='https://literaria.com.co')=>fetch(base+'/api/telemetry',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(payload)});
 assert.equal((await post([{name:'LCP',value:1200,path:'/producto/private'}])).status,204);
 assert.equal((await post([{name:'error',value:1,path:'/'}])).status,204);
 assert.equal((await post([{name:'LCP',value:1200}],'https://evil.test')).status,403);
 assert.equal((await post([{name:'arbitrary',value:10}])).status,400);
 assert.equal((await post([{name:'CLS',value:-1}])).status,400);
 assert.equal((await fetch(base+'/api/telemetry/client.js')).status,200);
 // Periodic reader is 15 seconds; this proves the actual OTLP wire contract.
 const deadline=Date.now()+22000;
 while(!batches.length && Date.now()<deadline) await new Promise(r=>setTimeout(r,100));
 assert.ok(batches.length,err);
 const metrics=batches.flatMap(b=>b.resourceMetrics.flatMap(r=>r.scopeMetrics.flatMap(s=>s.metrics)));
 const find=n=>metrics.find(m=>m.name===n);
 assert.ok(find('store_http_requests'));
 const points=find('store_http_requests').sum.dataPoints;
 const attr=(p,k)=>p.attributes.find(a=>a.key===k)?.value.stringValue;
 assert.ok(points.some(p=>attr(p,'status')==='503'));
 assert.ok(points.some(p=>attr(p,'traffic')==='synthetic'));
 assert.ok(find('store_http_aborted'));
 const hist=find('store_http_duration_seconds').histogram;
 assert.equal(hist.aggregationTemporality,2);
 assert.ok(hist.dataPoints.every(p=>p.explicitBounds.includes(2)));
 assert.ok(find('store_browser_vital'));
 assert.ok(find('store_browser_errors'));
 assert.doesNotMatch(JSON.stringify(batches),/private|email=|evil\.test/);
});
