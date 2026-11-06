"""Keep Docker build contexts self-contained. Use --check in CI."""
import pathlib, sys
root=pathlib.Path(__file__).resolve().parent
files=['package.json','package-lock.json','build.cjs','preload.cjs','routes.cjs','browser.js']
for app in ['backend','frontends/literaria','frontends/filosofica','frontends/segundazo']:
    dest=root.parent/'libreria'/app/'telemetry'
    if '--check' not in sys.argv: dest.mkdir(exist_ok=True)
    for name in files:
        content=(root/'agent'/name).read_bytes()
        target=dest/name
        if '--check' in sys.argv:
            if not target.exists() or target.read_bytes()!=content: raise SystemExit('Run python3 apps/monitoring/sync-agent.py')
        else: target.write_bytes(content)
print('Agent build contexts are synchronized')
