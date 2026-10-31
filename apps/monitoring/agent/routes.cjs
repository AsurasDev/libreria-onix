// Deliberately bounded labels: never export URLs, ISBNs, cart IDs or query strings.
exports.route = function route(raw, service) {
  const path = String(raw || '/').split('?')[0];
  if (path === '/health' || path === '/api/health') return 'health';
  if (path.startsWith('/api/telemetry')) return 'telemetry';
  if (path.startsWith('/_next/') || /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?|pdf)$/.test(path)) return 'asset';
  if (service === 'medusa') {
    if (/^\/store\/carts(?:\/|$)/.test(path)) return 'cart';
    if (/^\/store\/(?:payment|mercadopago)/.test(path)) return 'payment';
    if (/^\/store\/products(?:\/|$)/.test(path)) return 'catalog';
    if (/^\/store\/customers(?:\/|$)/.test(path)) return 'account';
    if (/^\/(?:auth|admin|app)(?:\/|$)/.test(path)) return 'admin_auth';
    return path.startsWith('/store/') ? 'store_other' : 'other';
  }
  const p = path.replace(/^\/[a-z]{2}(?=\/|$)/, '') || '/';
  if (p === '/') return 'home';
  if (/^\/(?:producto|products)\//.test(p)) return 'product';
  if (/^\/(?:catalogo|catalog|store|coleccion|collections|categories)(?:\/|$)/.test(p)) return 'catalog';
  if (/^\/(?:buscar|busqueda|search|api\/catalog-search)(?:\/|$)/.test(p)) return 'search';
  if (/^\/(?:bolsa|cart)(?:\/|$)/.test(p)) return 'cart';
  if (/^\/checkout(?:\/|$)/.test(p)) return 'checkout';
  if (/^\/(?:cuenta|account|wishlist)(?:\/|$)/.test(p)) return 'account';
  return 'other';
};
exports.method = value => ['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].includes(value) ? value : 'OTHER';
exports.traffic = headers => headers['x-literaria-synthetic'] === '1' || /LiterariaMonitor/.test(headers['user-agent'] || '') ? 'synthetic' : 'real';
