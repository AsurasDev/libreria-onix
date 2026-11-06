"""Read-only live contract check. No fixture substitutes or silent skips."""
import json
from datetime import datetime
from zoneinfo import ZoneInfo
from fx_sources import fetch_rates
print(json.dumps({'ok':True,'source':'live official APIs',**fetch_rates(datetime.now(ZoneInfo('America/Bogota')).date())},indent=2))
