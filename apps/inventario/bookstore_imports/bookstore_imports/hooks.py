app_name = 'bookstore_imports'
app_title = 'Importación de proveedores'
app_publisher = 'Libreria'
app_description = 'Catálogos de proveedores con revisión previa'
app_email = 'admin@example.com'
app_license = 'MIT'
required_apps = ['erpnext']

doc_events = {'Local Inventory Import': {'validate': 'bookstore_imports.local_inventory.validate'}, 'Stock Entry': {'validate': 'bookstore_imports.bookstores.validate_stock_load'}, 'Stock Reconciliation': {'validate': 'bookstore_imports.bookstores.validate_stock_load'}, 'Celesa Import': {'validate': 'bookstore_imports.bookstores.validate_import'}, 'Item': {'validate': 'bookstore_imports.secondhand.validate'}, 'Celesa Publisher': {'before_insert': 'bookstore_imports.publishers.normalize_publisher', 'before_validate': 'bookstore_imports.publishers.normalize_publisher'}}
