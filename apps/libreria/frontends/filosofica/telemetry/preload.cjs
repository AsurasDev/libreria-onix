const http = require('node:http');
const dc = require('node:diagnostics_channel');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { route, method, traffic } = require('./routes.cjs');

if (process.env.STORE_TELEMETRY_ENABLED === 'true' && !globalThis.__literariaTelemetry && !/(?:npm|npx)-cli\.js$/.test(process.argv[1] || '') && !process.argv.includes('db:migrate')) {
  const { MeterProvider, PeriodicExportingMetricReader } = require('@opentelemetry/sdk-metrics');
  const { resourceFromAttributes } = require('@opentelemetry/resources');
  const { OTLPMetricExporter } = require('@opentelemetry/exporter-metrics-otlp-http');
  // The service label names the process (ADR 0002: medusa, medusa-filosofica…);
  // kind picks the route table and the browser endpoints.
  const service = process.env.OTEL_SERVICE_NAME || 'storefront';
  const kind = service === 'medusa' || service.startsWith('medusa-') ? 'medusa' : 'storefront';
  const exporter = new OTLPMetricExporter();
  const reader = new PeriodicExportingMetricReader({ exporter, exportIntervalMillis: 15000, exportTimeoutMillis: 5000 });
  const provider = new MeterProvider({resource: resourceFromAttributes({
    'service.name': service,
    'service.instance.id': `${process.env.RAILWAY_REPLICA_ID || process.env.HOSTNAME || 'local'}:${process.pid}`,
    'deployment.environment.name': process.env.RAILWAY_ENVIRONMENT_NAME || 'local',
  }), readers: [reader]});
  const meter = provider.getMeter('literaria.store', '1.0.0');
  const requests = meter.createCounter('store_http_requests', {description:'Completed HTTP requests'});
  const aborted = meter.createCounter('store_http_aborted', {description:'Connections closed before a response finished'});
  const duration = meter.createHistogram('store_http_duration_seconds', {unit:'s', advice:{explicitBucketBoundaries:[.01,.025,.05,.1,.25,.5,1,2,3,5,10,30]}});
  const active = meter.createUpDownCounter('store_http_active');
  const outbound = meter.createHistogram('store_dependency_duration_seconds', {unit:'s', advice:{explicitBucketBoundaries:[.01,.05,.1,.25,.5,1,2,5,10,30]}});
  const outboundRequests = meter.createCounter('store_dependency_requests');
  const rum = meter.createHistogram('store_browser_vital', {description:'Browser Web Vitals; LCP/INP/TTFB milliseconds, CLS unitless', advice:{explicitBucketBoundaries:[0,.1,.25,1,100,200,500,800,1800,2500,4000,8000,15000]}});
  const browserErrors = meter.createCounter('store_browser_errors');
  meter.createObservableGauge('store_process_uptime_seconds').addCallback(o => o.observe(process.uptime(),{service}));
  meter.createObservableGauge('store_process_memory_bytes').addCallback(o => o.observe(process.memoryUsage().rss,{service}));
  globalThis.__literariaTelemetry = { provider };
  let tokens = 100, refill = Date.now();
  const emit = http.Server.prototype.emit;
  http.Server.prototype.emit = function(event, req, res, ...rest) {
    if (event !== 'request') return emit.call(this, event, req, res, ...rest);
    const path = String(req.url || '').split('?')[0];
    if (kind === 'storefront' && path.startsWith('/api/telemetry')) {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('X-Content-Type-Options','nosniff');
      if (path === '/api/telemetry/client.js' && req.method === 'GET') {
        try { res.setHeader('Content-Type','application/javascript'); res.end(readFileSync(join(__dirname,'browser.js'))); }
        catch { res.statusCode=503; res.end(); }
        return true;
      }
      if (path !== '/api/telemetry' || req.method !== 'POST') {res.statusCode=404; res.end(); return true;}
      const expected = process.env.STORE_TELEMETRY_ORIGIN;
      if (!expected || req.headers.origin !== expected) {res.statusCode=403; res.end(); return true;}
      tokens = Math.min(100, tokens + (Date.now()-refill)/100); refill=Date.now();
      if (tokens < 1) {res.statusCode=429;res.end();return true;} tokens--;
      let body='', size=0;
      req.on('data', chunk => {size+=chunk.length;if(size<=4096) body+=chunk;});
      req.on('end', () => {
        if (size > 4096) {res.statusCode=413;res.end();return;}
        try {
          const payload=JSON.parse(body);
          if (!Array.isArray(payload) || payload.length>20) throw new Error('invalid');
          const parsed=payload.map(item => {
            if (!item || !['LCP','INP','CLS','TTFB','error','rejection'].includes(item.name)) throw new Error('invalid');
            if (!Number.isFinite(item.value) || item.value<0 || item.value>600000) throw new Error('invalid');
            return {name:item.name,value:item.value,route:route(item.path,kind)};
          });
          for(const item of parsed) {
            if (['error','rejection'].includes(item.name)) browserErrors.add(1,{service,route:item.route,kind:item.name});
            else rum.record(item.value,{service,route:item.route,vital:item.name});
          }
          res.statusCode=204;
        } catch {res.statusCode=400;}
        res.end();
      });
      req.on('error',()=>{ if(!res.writableEnded) {res.statusCode=400;res.end();} });
      return true;
    }
    const labels = { service, route:route(req.url,kind), method:method(req.method), traffic:traffic(req.headers) };
    if (['asset','health','telemetry'].includes(labels.route)) return emit.call(this,event,req,res,...rest);
    const start=performance.now(); let done=false;
    active.add(1,{service});
    const finish = completed => {
      if(done) return; done=true; active.add(-1,{service});
      if (!completed) {aborted.add(1,labels);return;}
      const attrs={...labels,status:String(res.statusCode)};
      requests.add(1,attrs); duration.record((performance.now()-start)/1000,attrs);
    };
    res.once('finish',()=>finish(true)); res.once('close',()=>finish(res.writableFinished));
    return emit.call(this,event,req,res,...rest);
  };
  const starts=new WeakMap();
  dc.channel('undici:request:create').subscribe(({request}) => starts.set(request,performance.now()));
  const record=({request,response}, failed=false) => {
    const start=starts.get(request); if(start===undefined)return; starts.delete(request);
    let destination='other';
    try {
      const target=process.env.MEDUSA_BACKEND_URL || process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL;
      if(target && new URL(request.origin).host === new URL(target).host) destination='medusa';
    } catch {}
    const attrs={service,destination,status:failed?'error':String(response.statusCode)};
    outbound.record((performance.now()-start)/1000,attrs); outboundRequests.add(1,attrs);
  };
  // Time to response headers, rather than full response body.
  dc.channel('undici:request:headers').subscribe(data=>record(data));
  dc.channel('undici:request:error').subscribe(data=>record(data,true));
  console.info(JSON.stringify({event:'store_telemetry_started',service}));
  // Do not intercept SIGTERM: preserve the application's own shutdown behavior.
  process.once('beforeExit',()=>provider.shutdown().catch(()=>{}));
}
