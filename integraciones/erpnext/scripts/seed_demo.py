"""Idempotent local bookstore fixture; uses ERPNext document APIs."""
import json
import os
from pathlib import Path

import frappe
from frappe.utils import add_days, nowdate

COMPANY = "Libreria Aurora Demo"
WAREHOUSE = "Estanteria Demo - LAD"
SUPPLIER = "Distribuidora Horizonte Demo"
BOOKS = [
    ("DEMO-PED-001", "Pedro Paramo", "Juan Rulfo", "Solo por encargo", 0, 49000, 32000, 7),
    ("DEMO-PED-002", "Los detectives salvajes", "Roberto Bolano", "Solo por encargo", 0, 89000, 60000, 12),
    ("DEMO-PED-003", "La invencion de Morel", "Adolfo Bioy Casares", "Solo por encargo", 0, 54000, 35000, 10),
    ("DEMO-INV-001", "El principito", "Antoine de Saint-Exupery", "Solo inventario", 8, 35000, 22000, 0),
    ("DEMO-INV-002", "Cien anos de soledad", "Gabriel Garcia Marquez", "Solo inventario", 5, 69000, 45000, 0),
    ("DEMO-INV-003", "La voragine", "Jose Eustasio Rivera", "Solo inventario", 3, 42000, 27000, 0),
    ("DEMO-MIX-001", "Rayuela", "Julio Cortazar", "Inventario y encargo", 2, 75000, 50000, 8),
    ("DEMO-MIX-002", "Ficciones", "Jorge Luis Borges", "Inventario y encargo", 4, 59000, 38000, 6),
    ("DEMO-MIX-003", "La casa de los espiritus", "Isabel Allende", "Inventario y encargo", 1, 65000, 42000, 9),
]


def ensure(doctype, name, values):
    if frappe.db.exists(doctype, name):
        return frappe.get_doc(doctype, name)
    return frappe.get_doc(dict(doctype=doctype, **values)).insert()


def setup():
    from erpnext.setup.setup_wizard.setup_wizard import setup_complete

    if not frappe.db.exists("Company", COMPANY):
        year = nowdate()[:4]
        setup_complete(frappe._dict(
            company_name=COMPANY, company_abbr="LAD", currency="COP", country="Colombia",
            chart_of_accounts="Standard", domain="Retail", fy_start_date=f"{year}-01-01",
            fy_end_date=f"{year}-12-31", bank_account="Banco Demo",
        ))
    system = frappe.get_single("System Settings")
    from frappe.desk.page.setup_wizard.setup_wizard import enable_setup_wizard_complete, disable_future_access
    for app in ("frappe", "erpnext"):
        enable_setup_wizard_complete(app)
    disable_future_access()
    system.update({"language": "es", "time_zone": "America/Bogota", "country": "Colombia", "currency": "COP", "setup_complete": 1, "enable_telemetry": 0})
    system.save()
    frappe.db.set_value("User", "Administrator", "language", "es")
    frappe.db.set_default("desktop:home_page", "workspace", "Administrator")
    settings = frappe.get_single("Stock Settings")
    settings.update({"allow_negative_stock": 0, "enable_stock_reservation": 1,
                     "allow_partial_reservation": 1, "auto_indent": 0})
    settings.save()
    ensure("Warehouse", WAREHOUSE, {"warehouse_name": "Estanteria Demo", "company": COMPANY,
                                     "parent_warehouse": "All Warehouses - LAD"})
    ensure("Supplier Group", "Proveedores Demo", {"supplier_group_name": "Proveedores Demo"})
    ensure("Supplier", SUPPLIER, {"supplier_name": SUPPLIER, "supplier_group": "Proveedores Demo",
        "supplier_type": "Company", "default_currency": "COP"})
    ensure("Customer Group", "Lectores Demo", {"customer_group_name": "Lectores Demo",
                                                "parent_customer_group": "All Customer Groups"})
    for name in ["Ana Encargos Demo", "Bruno Inventario Demo", "Carla Mixto Demo"]:
        ensure("Customer", name, {"customer_name": name, "customer_type": "Individual",
               "customer_group": "Lectores Demo", "territory": "All Territories", "default_currency": "COP"})
    for group in ["Libros Demo", "Solo por encargo", "Solo inventario", "Inventario y encargo"]:
        ensure("Item Group", group, {"item_group_name": group,
               "parent_item_group": "All Item Groups" if group == "Libros Demo" else "Libros Demo",
               "is_group": int(group == "Libros Demo")})
    from frappe.custom.doctype.custom_field.custom_field import create_custom_fields
    create_custom_fields({
        "Item": [
            {"fieldname": "custom_modalidad_libreria", "label": "Modalidad de venta", "fieldtype": "Select",
             "options": "\nSolo por encargo\nSolo inventario\nInventario y encargo", "insert_after": "item_group", "in_list_view": 1, "in_standard_filter": 1},
            {"fieldname": "custom_autor", "label": "Autor", "fieldtype": "Data", "insert_after": "custom_modalidad_libreria"},
            {"fieldname": "custom_edicion_demo", "label": "Edicion de demostracion", "fieldtype": "Data", "insert_after": "custom_autor"},
        ],
        "Sales Order": [{"fieldname": "custom_caso_demo", "label": "Caso de demostracion", "fieldtype": "Data",
                         "insert_after": "customer", "in_list_view": 1}],
    }, update=True)
    frappe.db.commit()


def catalog():
    for code, title, author, mode, qty, price, cost, days in BOOKS:
        item = ensure("Item", code, {
            "item_code": code, "item_name": title, "item_group": mode, "stock_uom": "Nos",
            "is_stock_item": 1, "is_sales_item": 1, "is_purchase_item": 1,
            "custom_modalidad_libreria": mode, "custom_autor": author,
            "custom_edicion_demo": "Edicion ficticia DEMO; sin ISBN comercial",
            "description": f"{title} — {author}. {mode}. Datos ficticios para pruebas; no representan una edicion comercial.",
            "lead_time_days": days,
            "item_defaults": [{"company": COMPANY, "default_warehouse": WAREHOUSE, "default_supplier": SUPPLIER}],
            "supplier_items": [{"supplier": SUPPLIER, "supplier_part_no": code}],
        })
        for name, rate, selling in [("Standard Selling", price, 1), ("Standard Buying", cost, 0)]:
            if not frappe.db.exists("Item Price", {"item_code": code, "price_list": name}):
                frappe.get_doc({"doctype": "Item Price", "item_code": code, "price_list": name,
                    "price_list_rate": rate, "currency": "COP", "selling": selling, "buying": 1-selling}).insert()
    if not frappe.db.exists("Stock Entry", {"remarks": "DEMO: existencias iniciales de libreria"}):
        entry = frappe.get_doc({"doctype": "Stock Entry", "stock_entry_type": "Material Receipt",
            "company": COMPANY, "remarks": "DEMO: existencias iniciales de libreria",
            "items": [{"item_code": b[0], "qty": b[4], "t_warehouse": WAREHOUSE,
                       "basic_rate": b[6], "valuation_rate": b[6]} for b in BOOKS if b[4]]})
        entry.insert()
        entry.submit()
    frappe.db.commit()


def scenarios():
    from erpnext.selling.doctype.sales_order.sales_order import make_purchase_order
    result = []
    cases = [
        ("01 - Solo por encargo", "Ana Encargos Demo", BOOKS[0], 1, 1, 0),
        ("02 - Desde inventario", "Bruno Inventario Demo", BOOKS[3], 2, 0, 1),
        ("03 - Mixto: 2 en almacen y 3 por comprar", "Carla Mixto Demo", BOOKS[6], 5, 3, 1),
    ]
    for label, customer, book, qty, buy_qty, reserve in cases:
        name = frappe.db.get_value("Sales Order", {"custom_caso_demo": label}, "name")
        if name:
            so = frappe.get_doc("Sales Order", name)
        else:
            so = frappe.get_doc({"doctype": "Sales Order", "customer": customer, "company": COMPANY,
                "transaction_date": nowdate(), "delivery_date": add_days(nowdate(), max(book[7], 1)),
                "selling_price_list": "Standard Selling", "currency": "COP", "conversion_rate": 1,
                "custom_caso_demo": label, "set_warehouse": WAREHOUSE, "reserve_stock": reserve,
                "items": [{"item_code": book[0], "qty": qty, "rate": book[5],
                           "warehouse": WAREHOUSE, "reserve_stock": reserve}],
                "terms": "<p>DEMOSTRACION LOCAL. Precios y disponibilidad ficticios. No enviar al proveedor.</p>"})
            so.insert()
            so.submit()
        if reserve and not frappe.db.exists("Stock Reservation Entry", {"voucher_no": so.name, "docstatus": 1}):
            so.db_set("reserve_stock", 1)
            for row in so.items:
                row.db_set("reserve_stock", 1)
            so.create_stock_reservation_entries(notify=False)
        purchase_name = None
        if buy_qty:
            purchase_name = frappe.db.get_value("Purchase Order Item", {"sales_order": so.name, "docstatus": 1}, "parent")
            if not purchase_name:
                po = make_purchase_order(so.name, [{"item_code": book[0], "supplier": SUPPLIER}])[0]
                for row in po.items:
                    row.qty = buy_qty
                    row.rate = book[6]
                    row.warehouse = WAREHOUSE
                po.buying_price_list = "Standard Buying"
                po.terms = "<p>Compra de demostracion. Pendiente de recepcion; no es una orden real.</p>"
                po.save()
                po.submit()
                purchase_name = po.name
        result.append({"caso": label, "sales_order": so.name, "purchase_order": purchase_name,
                       "libro": book[1], "cantidad_pedida": qty, "cantidad_comprada": buy_qty})
        frappe.db.commit()
    return result


def ui(cases):
    query = """
    SELECT i.name AS 'Codigo:Link/Item:145', i.item_name AS 'Libro:Data:205',
      i.custom_autor AS 'Autor:Data:175', i.custom_modalidad_libreria AS 'Modalidad:Data:175',
      COALESCE(b.actual_qty,0) AS 'Fisicos:Int:75',
      COALESCE(b.reserved_stock,0) AS 'Reservados:Int:90',
      GREATEST(COALESCE(b.actual_qty,0)-COALESCE(b.reserved_stock,0),0) AS 'Libres:Int:75',
      COALESCE(b.ordered_qty,0) AS 'Por recibir:Int:90',
      p.price_list_rate AS 'Precio COP:Currency:110', i.lead_time_days AS 'Plazo proveedor (dias):Int:150'
    FROM `tabItem` i
    LEFT JOIN `tabBin` b ON b.item_code=i.name AND b.warehouse='Estanteria Demo - LAD'
    LEFT JOIN `tabItem Price` p ON p.item_code=i.name AND p.price_list='Standard Selling'
    WHERE i.name LIKE 'DEMO-%%'
    ORDER BY i.custom_modalidad_libreria, i.name
    """
    name = "Catalogo Libreria Demo"
    report = frappe.get_doc("Report", name) if frappe.db.exists("Report", name) else frappe.new_doc("Report")
    report.update({"report_name": name, "ref_doctype": "Item", "report_type": "Query Report",
        "is_standard": "No", "module": "Stock", "query": query,
        "roles": [{"role": "System Manager"}, {"role": "Stock Manager"}, {"role": "Sales Manager"}]})
    report.save()
    html = """<div style="padding:16px">
    <h3>Tu libreria de prueba</h3><p>Nueve titulos, tres formas de vender. Moneda: COP. Todos los precios, proveedores y ediciones son ficticios.</p>
    <p><b>Solo por encargo:</b> sin existencias; confirmar proveedor y comprar para el cliente.<br>
    <b>Solo inventario:</b> vender lo disponible; no se genera compra en este ejemplo.<br>
    <b>Inventario y encargo:</b> reservar lo existente y comprar unicamente el faltante.</p>
    <p>El catalogo muestra cantidades en tiempo real: <b>fisicos</b>, <b>reservados</b>, <b>libres</b> y <b>por recibir</b>.</p>
    <h4>Pedidos listos para explorar</h4><ul>"""
    for c in cases:
        html += f'<li><a href="/app/sales-order/{c["sales_order"]}">{c["caso"]}</a>: {c["cantidad_pedida"]} × {c["libro"]}'
        if c["purchase_order"]:
            html += f' — <a href="/app/purchase-order/{c["purchase_order"]}">Compra de {c["cantidad_comprada"]} ejemplares</a>'
        html += "</li>"
    html += """</ul><p>Las compras estan confirmadas solo dentro de esta demo y pendientes de recepcion. No se envio ningun correo ni se registro un pago.</p>
    <p>Las modalidades clasifican el catalogo y guian estos ejemplos; no son reglas que bloqueen automaticamente futuras ventas o compras.</p></div>"""
    blockname = "Guia Libreria Demo"
    block = frappe.get_doc("Custom HTML Block", blockname) if frappe.db.exists("Custom HTML Block", blockname) else frappe.new_doc("Custom HTML Block")
    block.name = blockname
    block.html = html
    block.private = 0
    block.save()
    shortcuts = [
        {"label": "Catalogo y disponibilidad", "type": "Report", "link_to": name, "color": "Green"},
        {"label": "Libros", "type": "DocType", "link_to": "Item", "doc_view": "List", "color": "Blue"},
        {"label": "Pedidos de clientes", "type": "DocType", "link_to": "Sales Order", "doc_view": "List", "color": "Orange"},
        {"label": "Compras pendientes", "type": "DocType", "link_to": "Purchase Order", "doc_view": "List", "color": "Purple"},
    ]
    content = [{"id": "titulo", "type": "header", "data": {"text": "<span class=\"h4\">Libreria Demo</span>", "col": 12}}]
    content += [{"id": f"atajo{x}", "type": "shortcut", "data": {"shortcut_name": s["label"], "col": 3}} for x, s in enumerate(shortcuts)]
    content += [{"id": "guia", "type": "custom_block", "data": {"custom_block_name": blockname, "col": 12}}]
    workspace = frappe.get_doc("Workspace", "Libreria Demo") if frappe.db.exists("Workspace", "Libreria Demo") else frappe.new_doc("Workspace")
    workspace.update({"label": "Libreria Demo", "title": "Libreria Demo", "module": "Stock", "public": 1,
        "sequence_id": 0, "icon": "book-open", "content": json.dumps(content), "shortcuts": shortcuts,
        "custom_blocks": [{"custom_block_name": blockname, "label": blockname}]})
    workspace.save()
    frappe.db.commit()
    frappe.clear_cache()


def main():
    os.chdir("/home/frappe/frappe-bench/sites")
    frappe.init(site="frontend")
    frappe.connect()
    frappe.set_user("Administrator")
    try:
        setup()
        catalog()
        cases = scenarios()
        ui(cases)
        print(json.dumps({"company": COMPANY, "warehouse": WAREHOUSE, "cases": cases}, ensure_ascii=False, indent=2))
    finally:
        frappe.destroy()


if __name__ == "__main__":
    main()
