frappe.ui.form.on('Celesa Import', {
  refresh(frm) {
    frm.set_intro('Selecciona primero la librería de destino. Sube el CSV original de Celesa, guarda y analiza. Cada librería conserva sus artículos, ofertas y costos. La carga no agrega stock propio. La activación de venta exige precio, disponibilidad y metadatos completos. PRECIO NETO = compra EUR; PRECIO S/IVA se conserva por separado.');
    if(frm.is_new()) return;
    if(!['En cola','Importando','Importado'].includes(frm.doc.status)) {
      frm.add_custom_button('Analizar archivo', async () => {
        if(frm.is_dirty()) await frm.save();
        await frappe.call({method:'bookstore_imports.api.analyze',args:{name:frm.doc.name},freeze:true,freeze_message:'Validando el catálogo de Celesa…'});
        await frm.reload_doc();
      });
    }
    if(frm.doc.status==='Importado') {
      frm.add_custom_button('Revisar costos',async()=>{
        if(frm.is_dirty()) await frm.save();
        await frappe.call({method:'bookstore_imports.api.analyze_costs',args:{name:frm.doc.name},freeze:true,freeze_message:'Revisando costos por libro…'});
        await frm.reload_doc();
      });
      if(frm.doc.apply_costs && frm.doc.cost_review_hash) frm.add_custom_button('Aplicar costos revisados',()=>{
        if(frm.is_dirty()){frappe.msgprint('Guarda y revisa los costos de nuevo.');return;}
        frappe.confirm('Se aplicarán los costos por ejemplar según la vista previa. Los libros con precio diario activo usarán estos costos en su siguiente cálculo. ¿Continuar?',async()=>{
          await frappe.call({method:'bookstore_imports.api.apply_import_costs',args:{name:frm.doc.name},freeze:true,freeze_message:'Aplicando costos…'});
          await frm.reload_doc();
        });
      });
    }
    if(frm.doc.status==='Revisado' && !frm.doc.error_rows) {
      frm.add_custom_button('Importar libros y ofertas', () => {
        if(frm.is_dirty()) {frappe.msgprint('Guarda y analiza de nuevo antes de importar.');return;}
        frappe.confirm(`Se importarán ${frm.doc.valid_rows} libros y ofertas de Celesa. ${frm.doc.complete_catalog ? "Se retirarán las ofertas ausentes de la editorial según la vista previa." : "Carga parcial: se conservan las ofertas ausentes."} La venta solo se habilitará si se cumplen todos los requisitos. ¿Continuar?`, async () => {
          await frappe.call({method:'bookstore_imports.api.apply_import',args:{name:frm.doc.name},freeze:true});await frm.reload_doc();
        });
      });
    }
    if(['En cola','Importando'].includes(frm.doc.status)) frm.add_custom_button('Actualizar estado',()=>frm.reload_doc());
    let p={};try{p=JSON.parse(frm.doc.preview_json||'{}');}catch{}
    const esc=x=>frappe.utils.escape_html(String(x??''));
    let html='<p><b>Vista previa</b> · '+esc(p.valid_count||0)+' filas válidas · '+esc(p.error_count||0)+' errores</p>';
    if(p.catalog) html+='<p><b>'+esc(p.catalog.complete?'Catálogo completo de '+p.catalog.publisher:'Carga parcial')+'</b> · Ofertas a retirar: '+esc(p.catalog.missing_count)+'</p><p>'+esc((p.catalog.missing||[]).map(r=>r.isbn).join(', '))+'</p>';
    html+='<p>'+ (p.warnings||[]).map(esc).join('<br>')+'</p>';
    if(p.issues?.length)html+='<h5>Filas que debes corregir</h5><ul>'+p.issues.map(r=>'<li>Fila '+esc(r.line)+' · '+esc(r.isbn)+' · '+esc(r.error)+'</li>').join('')+'</ul>';
    html+='<p>Costos por ejemplar, no por pedido. Precio de referencia: (PVP EUR + importación EUR) × EUR/COP + importación COP. El PVP debe estar configurado en el libro; no se sustituye por el precio neto de compra.</p>';
    if(p.fx_reference)html+='<p>Tasa de referencia del '+esc(p.fx_reference.run_date)+': '+esc(p.fx_reference.eur_cop)+' COP/EUR. La vista previa no aprueba ni publica un precio.</p>';
    html+='<div style="overflow:auto"><table class="table table-bordered"><thead><tr><th>Fila</th><th>ISBN</th><th>Título</th><th>Compra EUR</th><th>Sin IVA EUR</th><th>Acción</th><th>Importación EUR</th><th>Importación COP</th><th>Aplicación de costos</th><th>Venta de referencia COP</th></tr></thead><tbody>';
    html+=(p.rows||[]).slice(0,100).map(r=>'<tr>'+[r.line,r.isbn,r.title,r.net_eur,r.retail_ex_vat_eur,r.action,r.import_eur??'Pendiente',r.import_cop??'Pendiente',r.cost_action,r.sale_preview_cop??'PVP, tasa o costos pendientes'].map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('');
    html+='</tbody></table></div><p>Se muestran las primeras 100 filas. El detalle completo se conserva en el análisis.</p>';
    if(frm.doc.result_json)html+='<pre>'+esc(frm.doc.result_json)+'</pre>';
    if(frm.doc.cost_result)html+='<h5>Última aplicación de costos</h5><pre>'+esc(frm.doc.cost_result)+'</pre>';
    frm.fields_dict.preview.$wrapper.html(html);
  },
  source_file(frm) {if(!frm.is_new()) frm.set_intro('Archivo cambiado: guarda y vuelve a analizar antes de importar.','orange');}
});
