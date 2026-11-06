"""Real storefront browser test, using the manifest from a successful full API journey."""
import subprocess
from pathlib import Path
root=next(p for p in Path(__file__).resolve().parents if (p/'projects.json').is_file())
if not (root/'.local-integration/pool/commerce-fixture.json').exists():
    raise SystemExit('Ejecutar primero la suite full; falta su evidencia real.')
raise SystemExit(subprocess.call([
 'docker','run','--rm','--network','libreria-onix-e2e-network',
 '-v',str(root)+':/workspace','-w','/workspace','-e','STOREFRONT_URL=http://storefront:8000',
 'libreria-onix-e2e-playwright:local','node',
 'test/integracion/production/node_modules/@playwright/test/cli.js','test',
 '--config=test/integracion/pool/browser/playwright.config.mjs']))
