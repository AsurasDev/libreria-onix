(() => {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const store = value => ({literaria:'Literaria',filosofica:'Filosófica'})[value] || esc(value);
  const stage = value => ({confirmed:'Confirmado',pending:'Pendiente',inaccessible:'No se pudo consultar',
    pending_or_inaccessible:'Pendiente de confirmar',configuration_missing:'Falta configurar',
    no_public_change_expected:'Sin venta habilitada'})[value] || 'Pendiente';
  const table = (headers, rows) => '<div class="table-responsive"><table class="table table-bordered"><thead><tr>' +
    headers.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const summary = (frm, result) => {
    let html = '<p><strong>Recepción: '+esc(frm.doc.status || 'Pendiente')+'</strong></p>';
    if (frm.doc.last_error) html += '<p class="text-danger">'+esc(frm.doc.last_error)+'</p>';
    if (result?.counts) html += '<p>Filas recibidas: '+esc(result.counts.received_rows)+
      ' · Válidas: '+esc(result.counts.valid_rows)+' · Rechazadas: '+esc(result.counts.rejected_rows)+'</p>';
    if (result?.issues?.length) html += '<h5>Filas rechazadas (no aplicadas)</h5>'+table(
      ['Línea original del CSV','Editorial','ISBN recibido','Error'],
      result.issues.map(r=>[esc(r.line),esc(r.publisher),esc(r.isbn_original ?? r.isbn),esc(r.error)]));
    if (result?.withdrawals?.length) html += '<h5>Ofertas Celesa no disponibles por ausencia en el archivo: '+esc(result.withdrawn_offers)+'</h5>'+table(
      ['Editorial','Librería','ISBN','Disponibilidad'],result.withdrawals.map(r=>[
        esc(r.publisher),store(r.bookstore_id),esc(r.isbn),esc(r.availability)]));
    if (result?.batches?.length) html += table(['Editorial','Librería','Lote nativo','Estado'],result.batches.map(r=>[
      esc(r.publisher),store(r.bookstore_id),'<a href="/desk/celesa-import/'+encodeURIComponent(r.import)+'">'+esc(r.import)+'</a>',esc(r.status)]));
    if (frm.doc.status==='Aplicado') html += '<p>La importación en ERPNext terminó. La publicación se comprueba por separado.</p>';
    if (result?.verification) {
      const verification = result.verification;
      html += '<h5>'+({confirmed:'Verificación confirmada (muestra)',pending:'Verificación pendiente',expired:'Verificación vencida; revisa las etapas pendientes y reintenta'})[verification.status]+'</h5><p>'+esc(verification.scope)+'</p>';
      html += table(['ISBN','Librería','Catálogo','PIM','Comercio','Tienda'],(verification.reports || []).map(r=>[
        esc(r.isbn),store(r.bookstore_id),...['directus','akeneo','medusa','storefront'].map(key=>stage(r.stages?.[key]))]));
      for (const r of verification.reports || []) if (/^https?:\/\//i.test(r.public_url || '')) html += '<p><a target="_blank" rel="noopener noreferrer" href="'+esc(r.public_url)+'">Abrir ficha '+esc(r.isbn)+' en '+store(r.bookstore_id)+'</a></p>';
    }
    frm.fields_dict.summary.$wrapper.html(html);
  };
  frappe.ui.form.on('Celesa Receipt', {
    refresh(frm) {
      frm.set_intro('Adjunta el CSV de Celesa y guarda. n8n identifica las editoriales; ERPNext resuelve las librerías configuradas en Celesa Publisher. Los ausentes de la editorial quedan no disponibles solo en Celesa; se conservan stock local y otros proveedores. Las filas inválidas se registran y las válidas se procesan. La descarga sigue siendo manual.');
      frm.set_df_property('source_file','read_only',Boolean(frm.doc.source_hash));
      let result;
      try { result = JSON.parse(frm.doc.result_json || '{}'); } catch { result = null; }
      summary(frm, result);
      if (!frm.is_new()) frm.add_custom_button('Actualizar estado', () => frm.reload_doc());
      if (!frm.is_new() && (frm.doc.status === 'Bloqueado' || result?.verification?.status === 'expired')) frm.add_custom_button('Reintentar tras corregir configuración', async () => {
        await frappe.call({method:'bookstore_imports.celesa_intake.retry',args:{name:frm.doc.name},freeze:true});
        await frm.reload_doc();
      });
    }
  });
})();
