from odoo import api, fields, models


class ProductTemplate(models.Model):
    _inherit = "product.template"

    book_demo = fields.Boolean("Libro de demostración", default=False)
    book_author = fields.Char("Autor")
    book_edition = fields.Char("Edición")
    book_policy = fields.Selection([
        ("on_demand", "Solo por encargo"),
        ("stock", "Solo inventario"),
        ("hybrid", "Inventario y encargo"),
    ], string="Modalidad de venta", help="Política comercial; no bloquea por sí sola operaciones.")
    book_lead_days = fields.Integer("Plazo proveedor (días)")


class ProductProduct(models.Model):
    _inherit = "product.product"

    book_reserved_qty = fields.Float("Reservados", compute="_compute_book_reserved_qty")

    @api.depends("qty_available", "free_qty")
    def _compute_book_reserved_qty(self):
        for product in self:
            product.book_reserved_qty = product.qty_available - product.free_qty


class SaleOrder(models.Model):
    _inherit = "sale.order"

    book_demo_case = fields.Char("Caso de demostración", copy=False)


class PurchaseOrder(models.Model):
    _inherit = "purchase.order"

    book_demo_sale_id = fields.Many2one("sale.order", string="Encargo de demostración", copy=False)
    book_import_case = fields.Char("Caso de compra local / importación", copy=False)
