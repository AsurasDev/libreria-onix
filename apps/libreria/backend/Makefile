# agent-workflow Node adapter.
# Runs package.json scripts through PM. A missing script fails on purpose.
# Only exit code 0 passes. A failed check prints VERIFY_FAIL: <target>;
# a missing package manager prints VERIFY_ENV.
# verify-pr picks the level with .agent-workflow/risk.py (or VERIFY_LEVEL):
#   low -> verify-low, normal -> verify-normal, critical or unknown -> verify-full.

# package.json declara packageManager pnpm; el Dockerfile instala con pnpm-lock.yaml.
PM ?= pnpm
DEPS_CMD ?= $(PM) install --frozen-lockfile
BASE ?= origin/main
PYTHON ?= python3
REPO_ROOT ?= $(shell git rev-parse --show-toplevel 2>/dev/null || pwd)
RISK ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/risk.py
SMOKE ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/smoke.py
VERIFY_LEVEL ?=
BASE_URL ?=
EXPECTED_COMMIT ?=

.PHONY: verify-quick verify-pr verify-full verify-smoke verify-low verify-normal deps \
	lint typecheck test integration check-pm

# Las pruebas de contrato, integración y E2E entre componentes viven en
# test/quality; su verify-full ejecuta el gate Docker (make qa-pr-check).
verify-quick: lint typecheck test
verify-normal: lint typecheck test
verify-full: lint typecheck test integration

verify-pr:
	@level="$(VERIFY_LEVEL)"; \
	if [ -z "$$level" ]; then level=$$($(RISK) classify --root "$(REPO_ROOT)" --base "$(BASE)" --output level 2>/dev/null) || level=critical; fi; \
	case "$$level" in low|normal|critical) ;; *) level=critical ;; esac; \
	echo "verify-pr: risk level $$level"; \
	case "$$level" in \
		low) $(MAKE) --no-print-directory verify-low ;; \
		normal) $(MAKE) --no-print-directory verify-normal ;; \
		*) $(MAKE) --no-print-directory verify-full ;; \
	esac

verify-low:
	@[ -f "$(REPO_ROOT)/.agent-workflow/risk.py" ] || { echo "VERIFY_ENV: .agent-workflow/risk.py not found"; exit 1; }
	@$(RISK) lint-files --root "$(REPO_ROOT)" --base "$(BASE)" || { echo "VERIFY_FAIL: $@"; exit 1; }

verify-smoke:
	@[ -f "$(REPO_ROOT)/.agent-workflow/smoke.py" ] || { echo "VERIFY_ENV: .agent-workflow/smoke.py not found"; exit 1; }
	@$(SMOKE) --base-url "$(BASE_URL)" --expected-commit "$(EXPECTED_COMMIT)"

deps: check-pm
	@$(DEPS_CMD) || { echo "VERIFY_FAIL: $@"; exit 1; }

check-pm:
	@command -v $(PM) >/dev/null 2>&1 || { echo "VERIFY_ENV: $(PM) not found"; exit 1; }

lint: check-pm
	@$(PM) run lint || { echo "VERIFY_FAIL: $@"; exit 1; }

typecheck: check-pm
	@$(PM) run typecheck || { echo "VERIFY_FAIL: $@"; exit 1; }

test: check-pm
	@$(PM) run test:unit || { echo "VERIFY_FAIL: $@"; exit 1; }

# Las pruebas de integración de Medusa necesitan PostgreSQL y Redis disponibles.
integration: check-pm
	@$(PM) run test:integration:http || { echo "VERIFY_FAIL: $@"; exit 1; }
	@$(PM) run test:integration:modules || { echo "VERIFY_FAIL: $@"; exit 1; }
