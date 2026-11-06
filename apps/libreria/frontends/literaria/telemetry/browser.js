import { onCLS, onINP, onLCP, onTTFB } from 'web-vitals';
if (!window.__literariaRum && !navigator.webdriver) {
  window.__literariaRum = true;
  let queue = [], total = 0;
  const flush = () => {
    if (!queue.length) return;
    const batch = queue; queue = [];
    const body=JSON.stringify(batch);
    if (!navigator.sendBeacon('/api/telemetry',new Blob([body],{type:'application/json'}))) {
      fetch('/api/telemetry',{method:'POST',body,headers:{'content-type':'application/json'},keepalive:true}).catch(()=>{});
    }
  };
  const record = (name,value) => {
    if(total++>=50) return;
    queue.push({name,value,path:location.pathname});
    if(queue.length>=10) flush();
  };
  for (const onVital of [onCLS,onINP,onLCP,onTTFB]) onVital(({name,value})=>record(name,value));
  addEventListener('error',()=>record('error',1));
  addEventListener('unhandledrejection',()=>record('rejection',1));
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden') flush();});
  addEventListener('pagehide',flush);
  setInterval(flush,15000);
}
