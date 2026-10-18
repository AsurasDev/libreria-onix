# Proyecto dentro del monorepo

Este directorio forma parte del único repositorio `libreria-onix`. Sigue `../AGENTS.md` y `../quality/README.md`.

Ejecuta las validaciones y crea el PR desde la raíz: `make qa-pr-check` y `make pr PR_ARGS="--draft --fill"`. CI, Docker, referencias visuales y hooks se administran en la raíz; no crees workflows ni repositorios Git independientes aquí.
