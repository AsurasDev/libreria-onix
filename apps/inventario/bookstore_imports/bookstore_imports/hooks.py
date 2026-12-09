app_name = 'bookstore_imports'
app_title = 'Importación de proveedores'
app_publisher = 'Libreria'
app_description = 'Catálogos de proveedores con revisión previa'
app_email = 'admin@example.com'
app_license = 'MIT'
required_apps = ['erpnext']

doc_events = {'Local Inventory Import': {'validate': 'bookstore_imports.local_inventory.validate'}, 'Stock Entry': {'validate': 'bookstore_imports.bookstores.validate_stock_load'}, 'Stock Reconciliation': {'validate': 'bookstore_imports.bookstores.validate_stock_load'}, 'Celesa Import': {'validate': 'bookstore_imports.bookstores.validate_import'}, 'Item': {'validate': 'bookstore_imports.secondhand.validate'}, 'Celesa Publisher': {'before_insert': 'bookstore_imports.publishers.normalize_publisher', 'before_validate': 'bookstore_imports.publishers.normalize_publisher'}}

doc_events['Celesa Receipt'] = {'validate': 'bookstore_imports.celesa_intake.validate_receipt', 'on_update': 'bookstore_imports.celesa_intake.queue_receipt'}
scheduler_events = {'cron': {'*/5 * * * *': ['bookstore_imports.celesa_intake.dispatch_pending']}}
