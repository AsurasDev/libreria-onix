.PHONY: help install dev backend storefront build seed postgres redis services stop test test-e2e test-contract

POSTGRES_PORT ?= 5432
REDIS_PORT    ?= 6379

.DEFAULT_GOAL := help

help: ## Muestra esta ayuda
	@grep -E '^[a-zA-Z0-9_-]+[a-zA-Z0-9_:-]*:.*?## .*$$' $(MAKEFILE_LIST) | \
	  sed 's/:.*## /\t/' | \
	  awk -F'\t' '{printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'

install: ## Instala dependencias del workspace
	npm install

dev: ## Lanza backend y storefront en paralelo (puertos 9000 y 8000)
	npm run dev

backend: ## Lanza solo el backend Medusa (puerto 9000)
	npm run backend:dev

storefront: ## Lanza solo el storefront Next.js (puerto 8000)
	npm run storefront:dev

build: ## Compila ambas apps con Turborepo
	npm run build

seed: ## Ejecuta seeds de la base de datos del backend
	npm run backend:seed

postgres: ## Inicia PostgreSQL en Docker (POSTGRES_PORT=5432, DB: libreria-medusa)
	@if lsof -i :$(POSTGRES_PORT) -sTCP:LISTEN -t > /dev/null 2>&1; then \
	  echo "ERROR: el puerto $(POSTGRES_PORT) ya está en uso. Detén el proceso con: make stop"; \
	  exit 1; \
	fi
	@docker run --rm -d --name libreria-postgres-$(POSTGRES_PORT) \
	  -e POSTGRES_USER=postgres \
	  -e POSTGRES_PASSWORD=postgres \
	  -e POSTGRES_DB=libreria-medusa \
	  -p $(POSTGRES_PORT):5432 \
	  postgres:15 && echo "PostgreSQL listo en localhost:$(POSTGRES_PORT) (DB: libreria-medusa)"

redis: ## Inicia Redis en Docker (REDIS_PORT=6379)
	@if lsof -i :$(REDIS_PORT) -sTCP:LISTEN -t > /dev/null 2>&1; then \
	  echo "ERROR: el puerto $(REDIS_PORT) ya está en uso. Detén el proceso con: make stop"; \
	  exit 1; \
	fi
	@docker run --rm -d --name libreria-redis-$(REDIS_PORT) \
	  -p $(REDIS_PORT):6379 \
	  redis:7-alpine && echo "Redis listo en localhost:$(REDIS_PORT)"

services: postgres redis ## Inicia todos los servicios Docker del proyecto (PostgreSQL + Redis)

stop: ## Detiene todos los servicios Docker del proyecto (postgres y redis)
	@docker ps -q --filter "name=libreria-postgres" | xargs -r docker stop && echo "PostgreSQL detenido" || echo "No hay contenedores libreria-postgres"
	@docker ps -q --filter "name=libreria-redis" | xargs -r docker stop && echo "Redis detenido" || echo "No hay contenedores libreria-redis"

test-e2e: ## Ejecuta suite Playwright e2e (requiere storefront en localhost:8000)
	cd apps/test/e2e && npx playwright install --with-deps chromium --quiet && npx playwright test

test-contract: ## Ejecuta tests de contrato Python (requiere backend en localhost:9000)
	cd apps/test/contract && pip3 install -q -r requirements.txt && python3 -m pytest tests/ -v

test: ## Ejecuta todas las suites de test (test-e2e + test-contract)
	$(MAKE) test-e2e && $(MAKE) test-contract
