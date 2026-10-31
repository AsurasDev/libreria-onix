#!/usr/bin/env bash
set -euo pipefail
if [[ "${GITHUB_ACTIONS:-}" != true || "${QUALITY_HOSTED_RUNNER:-}" != github-hosted || "${RUNNER_OS:-}" != Linux ]]; then
  echo 'La limpieza solo está permitida en un runner Linux efímero hospedado por GitHub.' >&2
  exit 2
fi
case "${1:-prepare}" in
  prepare)
    # This job uses Docker, Python and Node; these hosted SDKs are unrelated.
    df -h /
    sudo rm -rf -- /usr/share/dotnet /usr/local/lib/android /opt/ghc /usr/local/.ghcup /opt/hostedtoolcache/CodeQL
    docker image prune --all --force
    python3 - <<'PY'
import shutil
from pathlib import Path
path=Path('/var/lib/docker')
free=shutil.disk_usage(path if path.exists() else '/').free
print(f'Disco disponible para Docker: {free / 1024**3:.1f} GiB')
if free < 25 * 1024**3:
    raise SystemExit('El recorrido completo necesita al menos 25 GiB libres al preparar el runner.')
PY
    ;;
  trim)
    # Images have been loaded into Docker and build caches exported to GitHub.
    # Only the selected Buildx builder cache is discarded, never loaded images.
    docker buildx prune --all --force
    df -h /
    ;;
  *) echo 'Uso: prepare-ci.sh [prepare|trim]' >&2; exit 2 ;;
esac
