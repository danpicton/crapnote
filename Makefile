# All commands for the repo. Run `make` to list the targets.

BINARY := /tmp/crapnote-server

GO_TAGS     := sqlite_fts5
# Only vX.Y.Z tags: each release also has a cli/vX.Y.Z tag on the same commit.
GIT_VERSION := $(shell git describe --tags --match 'v*' --always --dirty 2>/dev/null || echo dev)
CLI_VERSION ?= $(GIT_VERSION)
UI_EMBED    := backend/cmd/server/ui/build

GO_BUILD_FLAGS := -tags $(GO_TAGS) -ldflags "-X main.version=$(GIT_VERSION)"

# Use the installed Go rather than silently downloading another toolchain.
export GOTOOLCHAIN := local

# Env vars (override from the shell, e.g. ADMIN_PASSWORD=hunter2 make run)
# PUBLIC_* vars are read by Vite at build time, so they're exported to all
# child processes.
# ADMIN_PASSWORD has no default on purpose: the initial admin is seeded into
# the database on first run, so `make run` refuses to start without one rather
# than silently creating a well-known admin/admin login.
# The server inherits ADMIN_USERNAME and ADMIN_PASSWORD from the environment.
# Never expand $(ADMIN_PASSWORD) in a recipe: make would print it, and any `$`,
# quote or space in it would be mangled before it reached the server.
ADMIN_USERNAME          ?= admin
PUBLIC_SYNC_INTERVAL_MS ?= 20000
export ADMIN_USERNAME PUBLIC_SYNC_INTERVAL_MS

.DEFAULT_GOAL := help

.PHONY: help build run require-admin-password embed-frontend \
        build-backend run-backend test-backend lint-backend apispec \
        build-frontend test-frontend lint-frontend check-frontend \
        build-cli test-cli build-extension test-extension check-extension \
        test-scripts test-e2e ci ci-full release

## help: list the available targets
help:
	@awk -F': ' '/^## [a-z0-9-]+: / { \
		name = substr($$1, 4); sub(/^[^:]*: /, ""); \
		printf "  %-17s %s\n", name, $$0 }' $(firstword $(MAKEFILE_LIST))

# ── Whole app ────────────────────────────────────────────────────────────────

## build: production build — frontend embedded in the server binary
build: embed-frontend
	cd backend && CGO_ENABLED=1 go build $(GO_BUILD_FLAGS) -o $(BINARY) ./cmd/server

# Build the frontend and copy it into the go:embed directory. .gitkeep is
# tracked and must survive: go:embed needs a file in the directory.
embed-frontend:
	cd frontend && npm ci && npm run build
	find $(UI_EMBED) -mindepth 1 ! -path $(UI_EMBED)/.gitkeep -delete
	cp -r frontend/build/. $(UI_EMBED)/

require-admin-password:
	@test -n "$$ADMIN_PASSWORD" || { \
		echo "ERROR: ADMIN_PASSWORD is not set. The initial admin is seeded"; \
		echo "into the database on first run — set a strong password, e.g.:"; \
		echo "  ADMIN_PASSWORD='...' make run"; \
		exit 1; }

## run: production build, then run it (needs ADMIN_PASSWORD)
run: require-admin-password build
	$(BINARY)

# ── Backend ──────────────────────────────────────────────────────────────────

## build-backend: build backend/server without rebuilding the frontend
build-backend:
	cd backend && CGO_ENABLED=1 go build $(GO_BUILD_FLAGS) -o server ./cmd/server

## run-backend: run the server from source without rebuilding the frontend
run-backend:
	cd backend && CGO_ENABLED=1 go run $(GO_BUILD_FLAGS) ./cmd/server

## test-backend: run Go tests (with -race, matches CI)
test-backend:
	cd backend && CGO_ENABLED=1 go test -tags $(GO_TAGS) -race ./...

## lint-backend: go vet + golangci-lint (skips lint with warning if not installed)
lint-backend:
	cd backend && CGO_ENABLED=1 go vet -tags $(GO_TAGS) ./...
	@if command -v golangci-lint >/dev/null 2>&1; then \
		cd backend && golangci-lint run --build-tags $(GO_TAGS) ./...; \
	else \
		echo "⚠ golangci-lint not installed — skipping (CI will catch it)"; \
	fi

# A backend test fails when this file is stale; the CLI's parity test reads it.
## apispec: regenerate docs/api-contract.json from the apispec registry
apispec:
	cd backend && go run ./cmd/apispecgen ../docs/api-contract.json

# ── Frontend ─────────────────────────────────────────────────────────────────

## build-frontend: production frontend build (not copied into the embed dir)
build-frontend:
	cd frontend && npm run build

## test-frontend: run Vitest unit tests
test-frontend:
	cd frontend && npm test

## lint-frontend: ESLint
lint-frontend:
	cd frontend && npm run lint

## check-frontend: svelte-check + tsc
check-frontend:
	cd frontend && npm run check

# ── CLI ──────────────────────────────────────────────────────────────────────

## build-cli: build the crapnote CLI (pure Go, static — cross-compile with GOOS/GOARCH)
build-cli:
	cd cli && CGO_ENABLED=0 go build -trimpath \
		-ldflags "-s -w -X main.version=$(CLI_VERSION)" -o crapnote ./cmd/crapnote

## test-cli: vet + test the CLI module (with -race, matches CI)
test-cli:
	cd cli && go vet ./... && go test -race ./...

# ── Browser extension ────────────────────────────────────────────────────────

## build-extension: build the extension for Chrome and Firefox
build-extension:
	cd extension && npm run build

## test-extension: run the extension's Vitest unit tests
test-extension:
	cd extension && npm test

## check-extension: type-check the browser extension
check-extension:
	cd extension && npm run check

# ── CI and releases ──────────────────────────────────────────────────────────

## test-e2e: build everything then run Playwright tests
test-e2e: build
	cd e2e && SERVER_BIN=$(BINARY) npx playwright test

## test-scripts: test the release script against throwaway repositories
test-scripts:
	./scripts/release_test.sh

## ci: fast CI parity — lint, typecheck, unit tests, builds (no e2e, no docker build)
ci: lint-backend test-backend build-cli test-cli \
    lint-frontend check-frontend test-frontend build-frontend \
    check-extension test-extension build-extension test-scripts
	@echo "✓ make ci passed"

## ci-full: full CI parity including Playwright e2e
ci-full: ci test-e2e
	@echo "✓ make ci-full passed"

# BUMP and VERSION reach the script through the environment.
## release: tag main and publish it — BUMP=major|minor|patch or VERSION=X.Y.Z
release:
	@./scripts/release.sh
