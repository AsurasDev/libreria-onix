# Entrada única del monorepo. Cada proyecto conserva su propio directorio.
SHELL := /bin/bash
ONIX  := apps/catalogo-libros
RW    := railway

.DEFAULT_GOAL := help

help: ## Muestra esta ayuda
	@rg --no-filename '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) | awk -F':.*?## ' '{printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

clone: ## Comprueba que los proyectos están incluidos en el checkout
	python3 test/quality/check_projects.py

test: ## Pruebas del modelo ONIX
	cd $(ONIX) && npm ci --silent && npm test

# Producción: solo para personas. prod-guard exige CONFIRM_PRODUCTION=yes y una
# terminal interactiva, así que un agente o CI no puede ejecutarlos por accidente.
prod-guard:
	@[ "$$CONFIRM_PRODUCTION" = "yes" ] || { echo "PROD_BLOCKED: este target toca producción; exporta CONFIRM_PRODUCTION=yes si eres la persona responsable"; exit 1; }
	@[ -t 0 ] || { echo "PROD_BLOCKED: este target requiere una terminal interactiva"; exit 1; }

prod-onix-verify: prod-guard ## [producción] Consultas de verificación del esquema ONIX en PostGIS (railway ssh)
	cd $(ONIX) && $(RW) ssh --service PostGIS -- sh -lc 'psql "$$DATABASE_URL"' < schema/verify.sql
	cd $(ONIX) && $(RW) ssh --service PostGIS -- sh -lc 'psql "$$DATABASE_URL"' < schema/verify-codelists.sql
	cd $(ONIX) && $(RW) ssh --service PostGIS -- sh -lc 'psql "$$DATABASE_URL"' < schema/verify-thema.sql

prod-sync: prod-guard ## [producción] Dispara una sincronización Directus → Akeneo a mano
	@test -n "$$ONIX_SYNC_URL" || { echo "Falta ONIX_SYNC_URL"; exit 1; }
	@test -n "$$SYNC_SECRET"   || { echo "Falta SYNC_SECRET"; exit 1; }
	curl -s -X POST "$$ONIX_SYNC_URL/sync/products" \
	  -H "Authorization: Bearer $$SYNC_SECRET" \
	  -H 'Content-Type: application/json' -d '{}' | python3 -m json.tool

status: ## Estado del proyecto Railway enlazado (solo lectura)
	$(RW) status

test-local: ## Prueba local Directus → n8n → Akeneo → frontera Medusa
	./test/integracion/run-local.sh

clean-local: ## Elimina únicamente los contenedores y volúmenes de la prueba local
	./test/integracion/cleanup-local.sh

.PHONY: help clone test prod-guard prod-onix-verify prod-sync status test-local clean-local

# Owned-source unit coverage. Missing reports or a per-app result below 90% fail.
COVERAGE_APPS ?=
.PHONY: coverage-app-deps coverage-deps coverage-unit
coverage-app-deps: ## Instala una vez las dependencias que usan las doce mediciones
	npm ci --prefix apps/libreria --cache .local-quality/npm-cache
	$(MAKE) --no-print-directory -C apps/libreria/mercadopago deps
	$(MAKE) --no-print-directory -C apps/catalogo-libros deps
	$(MAKE) --no-print-directory -C apps/integraciones/n8n deps
	$(MAKE) --no-print-directory -C apps/inventario/bookstore_imports deps
	$(MAKE) --no-print-directory -C apps/enriquecimiento-editorial deps
	$(MAKE) --no-print-directory -C apps/monitoring deps
	# npm gestiona el workspace padre, pero backend usa pnpm; debe instalarse al final.
	$(MAKE) --no-print-directory -C apps/libreria/backend deps

coverage-deps:
	npm ci --prefix test/unit-coverage --cache .local-quality/npm-cache
	python3 -m pip install --target .local-quality/coverage-python --cache-dir .local-quality/pip-cache -r test/unit-coverage/requirements.txt

coverage-unit:
	PYTHONPATH="$(CURDIR)/.local-quality/coverage-python:$${PYTHONPATH}" python3 test/unit-coverage/run.py --minimum 90 $(COVERAGE_APPS)

# Contenedores locales de test/integracion: run-local-pool.py lee sus credenciales
# y fija TEST_TARGET=local; run.mjs rechaza cualquier destino que no sea local.
test-contracts: ## Contratos reales de las APIs de la librería (contenedores locales)
	python3 test/integracion/pool/run-local-pool.py contracts

test-integration-paths: ## Recorrido de catálogo entre Directus, Akeneo y Medusa (contenedores locales)
	python3 test/integracion/pool/run-local-pool.py paths

test-erp-path: ## Alta ISBN desde ERPNext hasta el borrador Medusa (contenedores locales)
	python3 test/integracion/pool/run-local-pool.py erp

.PHONY: test-contracts test-integration-paths test-erp-path

test-pricing: ## PVP más importación y cruce TRM × USD por EUR
	PYTHONPATH="$(CURDIR)/apps/inventario/scripts:$${PYTHONPATH}" python3 -m unittest discover -s apps/inventario/scripts/tests/unit -p 'test_*py'

.PHONY: test-pricing

test-pool-local: ## Contratos y recorridos reales contra los contenedores locales existentes
	python3 test/integracion/pool/run-local-pool.py all

test-fx-live: ## Contrato de consulta real a SFC y BCE (solo lectura)
	python3 apps/inventario/scripts/verify_fx_live.py

.PHONY: test-pool-local test-fx-live

# Suite Docker reproducible. No usa los entornos heredados ni producción.
QA_PATH ?= core
QA_SUITE ?= all
PR_ARGS ?= --draft --fill

qa-up: ## Levanta y prepara el recorrido QA_PATH (core por defecto)
	python3 test/quality/run.py up --path $(QA_PATH)

qa-test: ## Ejecuta QA_SUITE en el entorno preparado, sin reconstruir
	python3 test/quality/run.py test --suite $(QA_SUITE) --path $(QA_PATH)

qa: ## Prepara Docker y ejecuta todas las suites del recorrido elegido
	python3 test/quality/run.py all --path $(QA_PATH)

qa-all: qa ## Alias de qa; QA_PATH=full incluye todas las aplicaciones

qa-full: ## Recorre todas las aplicaciones y ejecuta todas las suites
	python3 test/quality/run.py all --path full

qa-ci: ## Conjunto rápido obligatorio: contratos, integración, E2E, visual y rendimiento
	python3 test/quality/run.py ci

qa-contracts: ## Contratos Python contra los servicios locales preparados
	python3 test/quality/run.py test --suite contracts --path $(QA_PATH)

contract-coverage: ## Exige 90 % del inventario contractual y 100 % de los críticos
	python3 test/quality/contract_coverage.py

integration-coverage: ## Exige 90 % de escenarios aplicables y 100 % de los críticos
	python3 test/quality/integration_coverage.py --path $(QA_PATH)

e2e-coverage: ## Exige 90 % de journeys E2E y 100 % de los críticos
	python3 test/quality/e2e_coverage.py --base "$(BASE)"

visual-coverage: ## Exige 90 % de estados visuales y 100 % de los críticos
	python3 test/quality/visual_coverage.py --base "$(BASE)"

performance-coverage: ## Exige 90 % de requisitos de rendimiento y 100 % de los críticos
	python3 test/quality/performance_coverage.py --path $(QA_PATH) --base "$(BASE)"

qa-integration: ## Integración real del recorrido elegido con QA_PATH
	python3 test/quality/run.py test --suite integration --path $(QA_PATH)

qa-e2e: ## E2E de la tienda con Playwright Python y Chromium
	python3 test/quality/run.py test --suite e2e

qa-visual: ## Compara la tienda con las capturas aprobadas
	python3 test/quality/run.py test --suite visual

qa-performance: ## Valida presupuestos HTTP, carga y uso del navegador
	python3 test/quality/run.py test --suite performance --path $(QA_PATH)

qa-baselines: ## Genera referencias visuales para revisión explícita, nunca en CI
	python3 test/quality/run.py baseline

qa-down: ## Elimina solo los contenedores y volúmenes literaria-quality
	python3 test/quality/run.py down

qa-hooks: ## Instala el gate pre-push en el repositorio y sus submódulos
	python3 test/quality/pr_gate.py install

qa-pr-check: ## Valida el alcance afectado y guarda recibo ligado a las fuentes
	python3 test/quality/pr_gate.py check --base "$(BASE)"

pr: ## Valida antes de crear PR; PR_ARGS permite elegir opciones
	python3 test/quality/pr_gate.py create-pr --base "$(BASE)" -- $(PR_ARGS)

.PHONY: qa-up qa-test qa qa-all qa-full qa-ci qa-contracts contract-coverage integration-coverage e2e-coverage visual-coverage performance-coverage qa-integration qa-e2e qa-visual qa-performance qa-baselines qa-down qa-hooks qa-pr-check pr

# Entorno de pruebas reproducible en macOS Apple Silicon.
COLIMA_CPU ?= 4
COLIMA_MEMORY ?= 12
COLIMA_DISK ?= 100

setup-local: ## Configura Colima y Rosetta, y comprueba Docker
	@command -v colima >/dev/null || { echo "Instala Colima antes de continuar."; exit 1; }
	@command -v docker >/dev/null || { echo "Instala Docker CLI antes de continuar."; exit 1; }
	@uname -s | rg -qx Darwin && uname -m | rg -qx arm64 || { echo "Este setup requiere macOS Apple Silicon."; exit 1; }
	@if colima status >/dev/null 2>&1; then colima stop; fi
	colima start --runtime docker --vm-type vz --vz-rosetta --cpu $(COLIMA_CPU) --memory $(COLIMA_MEMORY) --disk $(COLIMA_DISK)
	docker --context colima info >/dev/null
	colima ssh -- test -f /proc/sys/fs/binfmt_misc/rosetta
	colima ssh -- cat /proc/sys/fs/binfmt_misc/rosetta

qa-local-full: setup-local ## Configura Colima y ejecuta el gate completo
	DOCKER_CONTEXT=colima python3 test/quality/pr_gate.py check --path full --force

.PHONY: setup-local qa-local-full

# Contrato agent-workflow: recorre VERIFY_DIRS en orden y se detiene en el
# primer fallo. Cada carpeta tiene su adaptador Makefile. verify-pr clasifica
# el cambio con .agent-workflow/risk.py: low -> verify-low, normal ->
# verify-normal, critical o desconocido -> verify-full. Solo el código 0 aprueba.
VERIFY_DIRS := apps/libreria/backend apps/libreria/frontends/literaria apps/libreria/frontends/filosofica apps/libreria/frontends/segundazo apps/libreria/mercadopago apps/catalogo-libros apps/integraciones/n8n apps/inventario/bookstore_imports apps/enriquecimiento-editorial apps/monitoring test/quality

BASE ?= origin/main
PYTHON ?= python3
REPO_ROOT := $(CURDIR)
RISK ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/risk.py
SMOKE ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/smoke.py
DIFF_GUARD ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/diff_guard.py
VERIFY_LEVEL ?=
BASE_URL ?=
EXPECTED_COMMIT ?=

check-dirs:
	@if [ -z "$(strip $(VERIFY_DIRS))" ]; then \
		echo "VERIFY_ENV: VERIFY_DIRS is empty; list component folders in the root Makefile"; \
		exit 1; \
	fi

verify-quick: check-dirs ## Comprobaciones rápidas de cada componente antes de terminar una tarea
verify-normal: check-dirs ## Lint, tipos y pruebas de cada componente (riesgo normal)
verify-full: check-dirs ## Suite completa de cada componente, incluido el gate Docker
deps: check-dirs ## Instala las dependencias de cada componente

verify-quick verify-normal verify-full deps:
	@plan=$$($(PYTHON) .agent-workflow/test_scope.py --base "$(BASE)" --trusted-base --plan); \
	mode=$$(printf '%s' "$$plan" | $(PYTHON) -c 'import json,sys; print(json.load(sys.stdin)["mode"])'); \
	if [ "$@" != deps ] && [ "$$mode" = review-only ]; then \
		echo "$@: cambio documental; pruebas de aplicación no aplicables"; exit 0; \
	fi; \
	if [ "$@" != deps ] && { [ "$$mode" = component ] || [ "$$mode" = integration ]; }; then \
		$(PYTHON) .agent-workflow/selected_checks.py --base "$(BASE)" --target "$@"; exit $$?; \
	fi; \
	for dir in $(VERIFY_DIRS); do \
		echo "==> $@ in $$dir"; \
		$(MAKE) --no-print-directory -C "$$dir" $@ REPO_ROOT="$(REPO_ROOT)" BASE="$(BASE)" || { echo "VERIFY_FAIL: $@ ($$dir)"; exit 1; }; \
	done

verify-pr: check-dirs ## Elige verify-low, verify-normal o verify-full según el riesgo del cambio
	@if [ "$$($(PYTHON) .agent-workflow/test_scope.py --base "$(BASE)" --trusted-base)" = review-only ]; then \
		echo "verify-pr: cambio documental; pruebas de aplicación no aplicables"; exit 0; \
	fi; \
	plan=$$($(PYTHON) .agent-workflow/test_scope.py --base "$(BASE)" --trusted-base --plan); \
	mode=$$(printf '%s' "$$plan" | $(PYTHON) -c 'import json,sys; print(json.load(sys.stdin)["mode"])'); \
	if [ "$$mode" = component ]; then $(PYTHON) .agent-workflow/selected_checks.py --base "$(BASE)"; exit $$?; fi; \
	level="$(VERIFY_LEVEL)"; \
	if [ -z "$$level" ]; then level=$$($(RISK) classify --root "$(REPO_ROOT)" --base "$(BASE)" --output level 2>/dev/null) || level=critical; fi; \
	case "$$level" in low|normal|critical) ;; *) level=critical ;; esac; \
	if [ "$$level" != critical ]; then \
		guard=$$($(DIFF_GUARD) --root "$(REPO_ROOT)" --base "$(BASE)" --output level 2>/dev/null) || guard=critical; \
		if [ "$$guard" != none ]; then echo "verify-pr: diff-guard forces critical"; $(DIFF_GUARD) --root "$(REPO_ROOT)" --base "$(BASE)" || true; level=critical; fi; \
	fi; \
	echo "verify-pr: risk level $$level"; \
	case "$$level" in \
		low) $(MAKE) --no-print-directory verify-low ;; \
		normal) $(MAKE) --no-print-directory verify-normal ;; \
		*) $(MAKE) --no-print-directory verify-full ;; \
	esac

verify-low: ## Comprobaciones de archivos para cambios de riesgo bajo
	@[ -f "$(REPO_ROOT)/.agent-workflow/risk.py" ] || { echo "VERIFY_ENV: .agent-workflow/risk.py not found"; exit 1; }
	@$(RISK) lint-files --root "$(REPO_ROOT)" --base "$(BASE)" || { echo "VERIFY_FAIL: $@"; exit 1; }

verify-smoke: ## Comprobación de solo lectura de un entorno desplegado (BASE_URL=...)
	@[ -f "$(REPO_ROOT)/.agent-workflow/smoke.py" ] || { echo "VERIFY_ENV: .agent-workflow/smoke.py not found"; exit 1; }
	@$(SMOKE) --base-url "$(BASE_URL)" --expected-commit "$(EXPECTED_COMMIT)"

.PHONY: verify-quick verify-pr verify-full verify-smoke verify-low verify-normal deps check-dirs

pact-deps: ## Instala las herramientas de contrato fijadas en el lockfile
	npm ci --prefix test/pact

pact-consumer: ## Contratos de consumidores (PACT_PARTICIPANTS permite seleccionar)
	node test/pact/run.mjs consumer $(PACT_PARTICIPANTS)

pact-provider: ## Verificación de proveedores QA contra los contratos generados
	QUALITY_TEST_ENV=docker-local-only node test/pact/run.mjs provider $(PACT_PARTICIPANTS)

test-plan: ## Explica las pruebas seleccionadas con la política de la rama base
	$(PYTHON) .agent-workflow/test_scope.py --base "$(BASE)" --trusted-base --plan

.PHONY: pact-deps pact-consumer pact-provider test-plan
