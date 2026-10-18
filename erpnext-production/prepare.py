from pathlib import Path
import shutil
root=Path(__file__).resolve().parent
(root/'scripts').mkdir(exist_ok=True)
for name in ['pending_books.py','commerce_policy.py','commerce_bridge.py','commerce_orders.py','fx_sources.py','daily_fx.py','setup_commerce.py','setup_fx.py']:
    shutil.copy2(root.parent/'erpnext-local/scripts'/name,root/'scripts'/name)
shutil.copytree(root.parent/'erpnext-local/bookstore_imports',root/'bookstore_imports',dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__','*.egg-info','tests','integration_tests.py'))
