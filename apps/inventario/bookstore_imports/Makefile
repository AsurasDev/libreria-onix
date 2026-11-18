# agent-workflow adapter (Python, unittest).
# Only exit code 0 passes. A failed check prints VERIFY_FAIL: <target>;
# a missing interpreter prints VERIFY_ENV.
# verify-pr picks the level with .agent-workflow/risk.py (or VERIFY_LEVEL):
#   low -> verify-low, normal -> verify-normal, critical or unknown -> verify-full.
# Las pruebas de integración (*_integration_tests.py) necesitan bench de ERPNext
# y se ejecutan desde el gate Docker: make qa-pr-check en la raíz.

PYTHON ?= python3
# Las pruebas unitarias solo usan la biblioteca estándar.
DEPS_CMD ?= true
BASE ?= origin/main
REPO_ROOT ?= $(shell git rev-parse --show-toplevel 2>/dev/null || pwd)
RISK ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/risk.py
SMOKE ?= $(PYTHON) $(REPO_ROOT)/.agent-workflow/smoke.py
VERIFY_LEVEL ?=
BASE_URL ?=
EXPECTED_COMMIT ?=

.PHONY: verify-quick verify-pr verify-full verify-smoke verify-low verify-normal deps test check-python

verify-quick: test
verify-normal: test
verify-full: test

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

check-python:
	@command -v $(PYTHON) >/dev/null 2>&1 || { echo "VERIFY_ENV: $(PYTHON) not found"; exit 1; }

deps: check-python
	@$(DEPS_CMD) || { echo "VERIFY_FAIL: $@"; exit 1; }

test: check-python
	@PYTHONPATH=. $(PYTHON) -m unittest discover -s tests/unit || { echo "VERIFY_FAIL: $@"; exit 1; }
