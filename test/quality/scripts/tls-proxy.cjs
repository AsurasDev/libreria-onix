// Ephemeral, isolated test certificate. Never used by a deployed application.
const https = require('https'), http = require('http'), fs = require('fs');
https.createServer({ key:fs.readFileSync('/tls/key.pem'), cert:fs.readFileSync('/tls/cert.pem') }, (req,res) => {
  const admin = /^(?:\/(app|admin)(\/|$)|\/auth\/(user|session|token)(\/|$))/.test(req.url);
  const asset = req.url.startsWith('/assets/');
  const upstream=http.request({hostname:admin?'medusa':asset?'directus':'storefront',port:admin?9000:asset?8055:8000,path:req.url,method:req.method,headers:{...req.headers,'x-forwarded-proto':'https'}}, response=>{
    res.writeHead(response.statusCode,response.headers);response.pipe(res);
  });
  upstream.on('error',()=>{res.writeHead(502);res.end('Storefront unavailable')});req.pipe(upstream);
}).listen(8443,'0.0.0.0');
