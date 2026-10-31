"""Publisher master uses the same canonical scope as supplier availability."""
import frappe
from .catalog import publisher_key


def normalize_publisher(doc,method=None):
    key=publisher_key(doc.publisher_name)
    if not key:frappe.throw('Indica el nombre de la editorial.')
    if not doc.is_new() and doc.name!=key:
        frappe.throw('Este nombre identifica otra editorial. Crea una editorial nueva para conservar el historial de las cargas.')
    doc.publisher_name=doc.publisher_name.strip()
    doc.publisher_key=key


def ensure_publisher(value):
    key=publisher_key(value)
    if key and not frappe.db.exists('Celesa Publisher',key):
        frappe.get_doc({'doctype':'Celesa Publisher','publisher_name':value.strip()}).insert()
    return key
