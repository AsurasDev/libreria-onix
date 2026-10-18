import os

company = env.company
cop = env.ref('base.COP')
cop.active = True
company.write({
    'name': 'Libreria Aurora Demo', 'country_id': env.ref('base.co').id,
    'currency_id': cop.id, 'email': False, 'phone': False,
})
env.ref('base.user_admin').write({
    'login': 'admin', 'password': os.environ['ODOO_ADMIN_PASSWORD'],
    'name': 'Administrador Libreria Demo', 'tz': 'America/Bogota',
})
env['ir.config_parameter'].sudo().set_param('web.base.url', 'http://127.0.0.1:8069')
env['ir.config_parameter'].sudo().set_param('web.base.url.freeze', 'True')
env.cr.commit()
print('Empresa y acceso local configurados.')
