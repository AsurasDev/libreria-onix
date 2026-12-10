import { akeneoClientFromEnvironment } from './akeneo-client.mjs';
import { clientFromEnvironment } from './directus-client.mjs';

const readJson = async (url, headers = {}) => {
  const response = await fetch(url, {headers, signal:AbortSignal.timeout(8000), redirect:'error'});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

export async function verifyCelesaCases(cases, {directus, akeneo, stores, json = readJson, page = fetch} = {}) {
  if (!Array.isArray(cases) || cases.length > 10 || cases.some(c => !/^97[89]\d{10}$/.test(c?.isbn ?? '') || !['literaria','filosofica'].includes(c?.bookstore_id))) {
    throw new Error('Se requieren hasta diez ISBN/destinos válidos');
  }
  if (!cases.length) return [];
  const results = [];
  for (const c of cases) {
    const withdrawal = c.expected_available === false;
    const report = {isbn:c.isbn,bookstore_id:c.bookstore_id,review_key:c.review_key,checked_at:new Date().toISOString(),stages:{}};
    let sourceTitle;
    try {
      const source = directus ?? clientFromEnvironment();
      if (!directus) {source.maxRetries=0; await source.login();}
      const books = (await source.request('/items/books?'+new URLSearchParams({'filter[isbn13][_eq]':c.isbn,fields:'id,isbn13,title,active,catalog_status'}))).data;
      report.stages.directus = books.length === 1 && books[0].isbn13 === c.isbn && (!c.expected_public || (books[0].active && books[0].catalog_status !== 'draft')) ? 'confirmed':'pending';
      if (c.expected_public && books.length===1) {
        const pending = (await source.request('/items/pending_books?'+new URLSearchParams({'filter[isbn13][_eq]':c.isbn,fields:'book_id,extraction_status',limit:'2'}))).data;
        if (pending.length!==1 || pending[0].book_id!==books[0].id || pending[0].extraction_status!=='completed') report.stages.directus='pending';
      }
      sourceTitle = books.length === 1 ? books[0].title : undefined;
      report.catalog_status = books.length === 1 ? books[0].catalog_status : null;
    } catch {report.stages.directus='inaccessible';}
    try {
      const pim = akeneo ?? akeneoClientFromEnvironment();
      const product = await pim.request('/products/'+c.isbn);
      report.stages.akeneo = product.identifier === c.isbn && sourceTitle && product.values?.onix_title?.some(v=>v.data===sourceTitle) && (!c.expected_public || product.enabled === true) ? 'confirmed':'pending';
    } catch {report.stages.akeneo='pending_or_inaccessible';}
    if (withdrawal) {
      // A withdrawal changes availability, not bibliographic publication.
      report.stages.directus='no_public_change_expected';
      report.stages.akeneo='no_public_change_expected';
    }
    const config = (stores ?? JSON.parse(process.env.CELESA_STORE_ENDPOINTS ?? '{}'))[c.bookstore_id];
    if (!c.expected_public && !withdrawal) {
      report.stages.medusa='no_public_change_expected';
      report.stages.storefront='no_public_change_expected';
    } else if (!config?.api_url || !config?.publishable_key || !config?.public_url || !config?.page_template?.includes('{handle}')) {
      report.stages.medusa='configuration_missing'; report.stages.storefront='configuration_missing';
    } else {
      try {
        const query = new URLSearchParams({q:c.isbn,limit:'100',fields:'id,handle,title,metadata,*variants,*variants.calculated_price,+variants.inventory_quantity'});
        if (config.region_id) query.set('region_id',config.region_id);
        const response = await json(config.api_url.replace(/\/$/,'')+'/store/products?'+query, {'x-publishable-api-key':config.publishable_key});
        const sku = c.bookstore_id === 'literaria' ? c.isbn : 'filosofica-'+c.isbn;
        const products = response.products.filter(p => p.variants?.some(v=>v.sku === sku));
        const product = products.length === 1 ? products[0] : null;
        const variant = product?.variants.find(v=>v.sku === sku);
        const price = variant?.calculated_price;
        const available = Boolean(variant && (variant.allow_backorder === true || Number(variant.inventory_quantity)>0));
        const deliveryMatches = !c.expected_lead_days || Number(product?.metadata?.erpnext_lead_days)===Number(c.expected_lead_days);
        if (withdrawal && products.length === 0) {
          report.stages.medusa='confirmed';
          report.stages.storefront='confirmed';
          report.availability_evidence='SKU ausente del catálogo público del canal';
          report.status=Object.values(report.stages).every(s=>s==='confirmed'||s==='no_public_change_expected')?'confirmed':'pending';
          results.push(report);
          continue;
        }
        report.stages.medusa = withdrawal ? (products.length === 1 && !available ? 'confirmed':'pending') : product && product.title===sourceTitle && available && deliveryMatches && price?.currency_code?.toLowerCase() === 'cop' && Number(c.expected_price_cop)>0 && Number(price.calculated_amount)===Number(c.expected_price_cop) ? 'confirmed':'pending';
        if (product?.handle && report.stages.medusa === 'confirmed') {
          const url = new URL(config.page_template.replace('{handle}',encodeURIComponent(product.handle)),config.public_url);
          if (url.origin !== new URL(config.public_url).origin) throw new Error('Origen público incompatible');
          const rendered = await page(url, {signal:AbortSignal.timeout(8000),redirect:'follow'});
          const text = (await rendered.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<[^>]+>/g,' ')
            .replace(/&#(x[0-9a-f]+|\d+);/gi, (entity,code) => {
              const value=code[0].toLowerCase()==='x'?parseInt(code.slice(1),16):Number(code);
              return value<=0x10ffff?String.fromCodePoint(value):entity;
            }).replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_,name)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[name]);
          report.public_url=url.href;
          const priceText = new Intl.NumberFormat('es-CO',{maximumFractionDigits:0}).format(Number(c.expected_price_cop));
          const plain = text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
          const delivery = !c.expected_lead_days || new RegExp(`\\b${Number(c.expected_lead_days)} dias habiles\\b`,'i').test(plain);
          const availabilityText = !withdrawal || /agotad[oa]|no disponible/i.test(plain);
          report.stages.storefront = rendered.ok && text.includes(c.isbn) && text.includes(product.title) && availabilityText && (withdrawal || (text.includes(priceText) && delivery)) ? 'confirmed':'pending';
        } else report.stages.storefront='pending';
      } catch {report.stages.medusa='pending_or_inaccessible';report.stages.storefront='pending_or_inaccessible';}
    }
    report.status = Object.values(report.stages).every(s=>s === 'confirmed' || s === 'no_public_change_expected') ? 'confirmed':'pending';
    results.push(report);
  }
  return results;
}
