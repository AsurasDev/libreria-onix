# Entrada única del sistema. Cada objetivo actúa sobre los submódulos.
SHELL := /bin/bash
ONIX  := onix-directus
RW    := railway

.DEFAULT_GOAL := help

help: ## Muestra esta ayuda
	@grep -hE '^[a-z-]+:.*?## ' $(MAKEFILE_LIST) | awk -F':.*?## ' '{printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

clone: ## Trae o actualiza los cuatro submódulos
	git submodule update --init --recursive --remote

test: ## Pruebas del modelo ONIX
	cd $(ONIX) && npm ci --silent && npm test

verify: ## Verificación contra los servicios desplegados
	cd $(ONIX) && $(RW) ssh --service PostGIS -- sh -lc 'psql "$$DATABASE_URL"' < schema/verify.sql
	cd $(ONIX) && $(RW) ssh --service PostGIS -- sh -lc 'psql "$$DATABASE_URL"' < schema/verify-codelists.sql
	cd $(ONIX) && $(RW) ssh --service PostGIS -- sh -lc 'psql "$$DATABASE_URL"' < schema/verify-thema.sql

sync: ## Dispara una sincronización Directus → Akeneo a mano
	@test -n "$$ONIX_SYNC_URL" || { echo "Falta ONIX_SYNC_URL"; exit 1; }
	@test -n "$$SYNC_SECRET"   || { echo "Falta SYNC_SECRET"; exit 1; }
	curl -s -X POST "$$ONIX_SYNC_URL/sync/products" \
	  -H "Authorization: Bearer $$SYNC_SECRET" \
	  -H 'Content-Type: application/json' -d '{}' | python3 -m json.tool

status: ## Estado de los tres proyectos de Railway
	@for p in directus-onix-books akeneo-pim-community libreria-medusa; do \
	  echo "── $$p"; $(RW) status --project "$$p" 2>/dev/null | grep -E '^\s+-|Status' || true; \
	done

.PHONY: help clone test verify sync status
