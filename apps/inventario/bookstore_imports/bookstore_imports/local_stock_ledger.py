"""Cumulative native ERP delivery acknowledgments, scoped to item and warehouse."""
import frappe

def delivered_total(item_code, warehouse):
    # Only deliveries emitted by the idempotent Medusa order adapter count.
    result = frappe.db.sql('''SELECT COALESCE(SUM(i.stock_qty),0)
      FROM `tabDelivery Note Item` i JOIN `tabDelivery Note` d ON d.name=i.parent
      WHERE d.docstatus=1 AND i.item_code=%s AND i.warehouse=%s
        AND COALESCE(d.custom_medusa_fulfillment_id,'')!='' ''', (item_code, warehouse))
    return result[0][0]
