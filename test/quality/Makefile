# agent-workflow adapter for the Docker quality gate (see README.md).
# Only exit code 0 passes. A failed check prints VERIFY_FAIL: <target>;
# a missing tool prints VERIFY_ENV. Docker is required: never skip it.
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

# The root owns the impact policy and the explicit manual entry point.
verify-pr verify-full:
	$(MAKE) --no-print-directory -C "$(REPO_ROOT)" $@ BASE="$(BASE)"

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
