frappe.ui.form.on('Local Inventory Import', {
  refresh(frm) {
    frm.add_custom_button(__('Descargar plantilla'), () => {
      window.location.href = '/api/method/bookstore_imports.local_inventory.template'
    })
    const preview = JSON.parse(frm.doc.preview_json || '{"rows":[]}')
    const esc = frappe.utils.escape_html
    frm.fields_dict.preview.$wrapper.html('<p>Cantidades absolutas por ISBN; los libros ausentes conservan su stock. Precios COP sin conversión.</p><table class="table"><thead><tr><th>Fila</th><th>ISBN</th><th>Cantidad</th><th>Precio COP</th><th>Errores</th></tr></thead><tbody>' + preview.rows.map(row => '<tr>' + [row.line,row.isbn,row.quantity,row.price_cop,row.errors.join(' ')].map(value => '<td>' + esc(String(value ?? '')) + '</td>').join('') + '</tr>').join('') + '</tbody></table>')
    if (frm.doc.status === 'Importado' || frm.is_new()) return
    frm.add_custom_button(__('Revisar archivo'), async () => {
      if (frm.is_dirty()) await frm.save()
      await frappe.call({method:'bookstore_imports.local_inventory.analyze',args:{name:frm.doc.name},freeze:true})
      await frm.reload_doc()
    })
    if (frm.doc.status === 'Revisado' && !frm.doc.error_rows) frm.add_custom_button(__('Aplicar inventario'), () => {
      frappe.confirm(__('Se aplicarán las cantidades revisadas y precios COP. Los ISBN ausentes se conservan. ¿Continuar?'), async () => {
        if (frm.is_dirty()) { frappe.msgprint(__('Guarda y revisa de nuevo los cambios.')); return }
        await frappe.call({method:'bookstore_imports.local_inventory.apply_import',args:{name:frm.doc.name},freeze:true})
        await frm.reload_doc()
      })
    })
  }
})
