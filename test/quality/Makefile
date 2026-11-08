# agent-workflow adapter for the Docker quality gate (see README.md).
# Only exit code 0 passes. A failed check prints VERIFY_FAIL: <target>;
# a missing tool prints VERIFY_ENV. Docker is required: never skip it.
# verify-pr picks the level with .agent-workflow/risk.py (or VERIFY_LEVEL):
#   low -> verify-low, normal -> verify-normal, critical or unknown -> verify-full.

PYTHON ?= python3
BASE ?= origin/main
REPO_ROOT ?= $(shell git rev-parse --show-toplevel 2>/dev/null || pwd)
RISK ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/risk.py
SMOKE ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/smoke.py
VERIFY_LEVEL ?=
BASE_URL ?=
EXPECTED_COMMIT ?=

.PHONY: verify-quick verify-pr verify-full verify-smoke verify-low verify-normal deps check-docker

# Pruebas unitarias del gate. Con pytest y requests en el host se ejecutan sin
# Docker (segundos); si faltan, en el contenedor runner; sin ninguno, VERIFY_ENV.
verify-quick verify-normal:
	@if $(PYTHON) -c "import pytest, requests" >/dev/null 2>&1; then \
		$(PYTHON) -m pytest -q -p no:cacheprovider -c $(REPO_ROOT)/test/quality/pytest.ini $(REPO_ROOT)/test/quality/tests/unit || { echo "VERIFY_FAIL: $@"; exit 1; }; \
	else \
		$(MAKE) --no-print-directory check-docker || exit 1; \
		$(PYTHON) $(REPO_ROOT)/test/quality/run.py unit || { echo "VERIFY_FAIL: $@"; exit 1; }; \
	fi

# Gate completo. En local: alcance por fronteras cambiadas y recibo ligado a las
# fuentes. En CI (QUALITY_GATE_WAIT=1) el gate Docker corre una sola vez, en el job
# quality-gate de quality.yml; aquí se espera su resultado en el mismo HEAD_SHA.
verify-full:
	@if [ "$$QUALITY_GATE_WAIT" = "1" ]; then \
		$(PYTHON) $(REPO_ROOT)/.agent-workflow/wait_check.py --check quality-gate --sha "$$HEAD_SHA" || exit 1; \
	else \
		$(MAKE) --no-print-directory check-docker || exit 1; \
		$(MAKE) --no-print-directory -C "$(REPO_ROOT)" qa-pr-check || { echo "VERIFY_FAIL: $@"; exit 1; }; \
	fi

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

# Las imágenes del gate se construyen dentro de run.py; en CI con
# QUALITY_GATE_WAIT=1 no hacen falta.
deps:
	@[ "$$QUALITY_GATE_WAIT" = "1" ] || $(MAKE) --no-print-directory check-docker

check-docker:
	@command -v docker >/dev/null 2>&1 || { echo "VERIFY_ENV: docker not found"; exit 1; }
	@docker info >/dev/null 2>&1 || { echo "VERIFY_ENV: docker daemon not reachable"; exit 1; }
