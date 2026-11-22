# agent-workflow adapter for apps/monitoring.
# The telemetry agent is injected into the backend and the three storefronts
# (NODE_OPTIONS preload), so its tests and copies are part of verify-*.
# Only exit code 0 passes. A failed check prints VERIFY_FAIL: <target>;
# a missing tool prints VERIFY_ENV.
#   verify-quick / verify-normal: agent copies in sync, build, node --test
#   verify-full: plus promtool rule tests and amtool config check (Docker images
#                pinned to the versions in the Dockerfiles)

PYTHON ?= python3
REPO_ROOT ?= $(shell git rev-parse --show-toplevel 2>/dev/null || pwd)
PROMETHEUS_IMAGE ?= prom/prometheus:v3.5.0
ALERTMANAGER_IMAGE ?= prom/alertmanager:v0.28.1

.PHONY: verify-quick verify-normal verify-full deps sync-check build test integration rules check-node check-docker

verify-quick verify-normal: sync-check test integration
verify-full: sync-check test integration rules

deps: check-node
	@cd agent && npm ci --silent || { echo "VERIFY_FAIL: $@"; exit 1; }

check-node:
	@command -v npm >/dev/null 2>&1 || { echo "VERIFY_ENV: npm not found"; exit 1; }

check-docker:
	@command -v docker >/dev/null 2>&1 || { echo "VERIFY_ENV: docker not found"; exit 1; }
	@docker info >/dev/null 2>&1 || { echo "VERIFY_ENV: docker daemon not reachable"; exit 1; }

# The agent is copied into apps/libreria/{backend,frontends/*}/telemetry.
sync-check:
	@$(PYTHON) sync-agent.py --check || { echo "VERIFY_FAIL: $@ (run python3 apps/monitoring/sync-agent.py)"; exit 1; }

build: check-node
	@[ -d agent/node_modules ] || { echo "VERIFY_ENV: apps/monitoring/agent/node_modules missing; run make deps"; exit 1; }
	@cd agent && npm run --silent build >/dev/null || { echo "VERIFY_FAIL: $@"; exit 1; }

test: build
	@node --experimental-vm-modules --test tests/unit/*.test.cjs tests/unit/*.test.mjs || { echo "VERIFY_FAIL: $@"; exit 1; }

rules: check-docker
	@docker run --rm --entrypoint promtool -v "$(CURDIR)/prometheus:/rules:ro" -w /rules $(PROMETHEUS_IMAGE) check rules alerts.yml || { echo "VERIFY_FAIL: $@ (promtool check rules)"; exit 1; }
	@docker run --rm --entrypoint promtool -v "$(CURDIR)/prometheus:/rules:ro" -w /rules $(PROMETHEUS_IMAGE) test rules alerts.test.yml || { echo "VERIFY_FAIL: $@ (promtool test rules)"; exit 1; }
	@docker run --rm --entrypoint amtool -v "$(CURDIR)/alertmanager:/am:ro" $(ALERTMANAGER_IMAGE) check-config /am/alertmanager.yml || { echo "VERIFY_FAIL: $@ (amtool check-config)"; exit 1; }

integration: build
	@node --test tests/integration/*.test.cjs
