# CrapNote

A full-stack progressive web app (PWA) notes application.

| Layer | Technology |
|---|---|
| Frontend | Svelte 5 (SvelteKit), Vitest |
| Backend | Go 1.27, `net/http` stdlib router |
| Database | SQLite with FTS5 |
| Deployment | Single Docker container; Go binary with Svelte output embedded via `go:embed` |

---

## Project structure

```
/
├── backend/
│   ├── cmd/server/          # main entrypoint + HTTP mux
│   ├── internal/
│   │   ├── auth/            # users, sessions, login/logout handlers, middleware
│   │   ├── db/              # Open(), embedded migration runner
│   │   │   └── migrations/  # versioned *.up.sql / *.down.sql files
│   │   ├── notes/           # (next)
│   │   ├── tags/
│   │   ├── trash/
│   │   ├── export/
│   │   └── search/
│   ├── static/              # go:embed target — populated from frontend build
│   └── go.mod
├── frontend/                # SvelteKit app
├── cli/                     # crapnote CLI (Go) — mirrors the API surface
├── e2e/                     # Playwright end-to-end tests
├── extension/               # browser extension (Chrome/Brave + Firefox) — see extension/README.md
├── deploy/
│   ├── docker-compose.yml
│   └── k8s/                 # Kubernetes manifests (Traefik IngressRoute)
├── scripts/                 # release script used by `make release`
├── Makefile                 # all build/test/release commands — run `make` to list them
└── Dockerfile               # multi-stage: node → go (CGO) → distroless/cc
```

---

## Prerequisites

- Go 1.27 (`go version`)
- gcc / build-essential (required for `mattn/go-sqlite3` CGO)
- Node 18+ / npm
- SQLite development headers (`libsqlite3-dev`) — only needed if building from scratch; the bundled amalgamation is used at link time

---

## Running the backend

```bash
# From the repo root. Plain `make` lists every target.

# Run (dev, without rebuilding the frontend)
make run-backend
# or: cd backend && GOTOOLCHAIN=local CGO_ENABLED=1 go run -tags sqlite_fts5 ./cmd/server

# Build binary
make build-backend  # outputs backend/server

# Run all tests
make test-backend   # GOTOOLCHAIN=local CGO_ENABLED=1 go test -tags sqlite_fts5 -race ./...
```

### Critical build constraints

| Constraint | Why |
|---|---|
| `-tags sqlite_fts5` | Enables FTS5 full-text search in the bundled SQLite. Without it migrations fail at the `notes_fts` virtual table step. |
| `GOTOOLCHAIN=local` | Uses the installed Go rather than silently downloading another toolchain. Install the version named in `backend/go.mod` or newer. |
| `CGO_ENABLED=1` | `mattn/go-sqlite3` is CGO-based. Pure-Go alternatives (`modernc.org/sqlite`) were unavailable in the build environment. |

The `Makefile` sets all three automatically. **Always use `make test-backend` / `make build-backend`** rather than bare `go` commands.

---

## Running the frontend

```bash
cd frontend
npm install
npm run dev       # dev server (http://localhost:5173)
npm test          # Vitest (jsdom)
npm run check     # svelte-check + tsc
npm run lint      # eslint
```

---

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `8080` | HTTP listen port |
| `DATABASE_PATH` | `notes.db` | Path to SQLite file |
| `ADMIN_USERNAME` | — | Seeded on first run if no users exist |
| `ADMIN_PASSWORD` | — | Seeded on first run if no users exist. **Set a strong value before first run** — the seeded credential persists in the database, and the deploy tooling (`deploy/docker-compose.yml`, `make run`) refuses to start without it |
| `SESSION_TTL_DAYS` | `7` | Session lifetime in days; refreshed on activity |
| `DEFAULT_THEME` | — | Global theme seeded on first run only; once an admin picks a theme in the UI, that stored choice wins on every later restart. Takes the lowercase theme **id** (e.g. `console-2001`), not the display label shown in the settings UI. A malformed value is always logged as a warning and ignored, whether or not a theme is already stored, and the server starts rather than failing |
| `METRICS_ADDR` | — | Address for the Prometheus `/metrics` listener, e.g. `:9090` or `127.0.0.1:9090`. Unset (the default) means metrics are not exposed at all; `/metrics` on the main port always returns 404. Bind it to a private interface — the exposition enumerates exercised routes, traffic and error rates, and Go runtime details. A value that cannot be bound aborts startup |
| `AUTO_LOCK_DAYS` | `7` | Age in days after which an untouched note is auto-locked by the daily background job; `0` disables auto-locking |
| `IMAGE_QUOTA_MB` | `100` | Per-user storage quota for uploaded images, in MB |
| `IMAGE_UPLOADS_PER_MINUTE` | `10` | Per-user rate limit on image uploads |
| `MAX_FAILED_LOGIN_ATTEMPTS` | `5` | Consecutive failed passwords, from one client IP against one username, before that pair is locked out |
| `LOCKOUT_COOLDOWN_MINUTES` | `15` | How long an automatic lockout lasts before clearing itself; manual admin locks never expire |
| `LOGIN_RATE_PER_MINUTE` | `5` | Per-IP rate limit on `POST /api/auth/login` |
| `LOGIN_RATE_BURST` | `5` | Burst allowance for the login limiter |
| `BEARER_RATE_PER_MINUTE` | `600` | Per-IP rate limit applied only to requests carrying an `Authorization` header |
| `BEARER_RATE_BURST` | `300` | Burst allowance for the bearer-auth limiter |
| `TRUST_PROXY` | `false` | Set to `1` only when the app sits behind exactly one trusted reverse proxy. When on, the client IP for rate limiting and audit logs is taken from the rightmost `X-Forwarded-For` entry (appended by the proxy; `X-Real-IP` as fallback) and `X-Forwarded-Proto: https` marks session cookies `Secure`. When off (the default), these headers are ignored — they are client-controlled — and the TCP peer address is used. |
| `LOG_FORMAT` | `text` | Set to `json` for structured JSON logs (what Alloy ships to Loki); anything else logs human-readable text |
| `LOG_LEVEL` | `info` | Log verbosity: `debug`, `info`, `warn` or `error`; an unrecognised value falls back to `info` |

Automatic lockout is counted per (client IP, submitted username) pair, not per
account, so guessing at a username locks out only the address doing the
guessing — the real owner keeps logging in from anywhere else. Usernames that
match no account are counted the same way, and a cooled-down client is turned
away before its password is even checked; that is what stops the guessing, and
it is not a way to enumerate accounts precisely because a name that does not
exist gets the identical reply. Outside a cool-down the login response refuses
to name a lock unless the submitted password was correct, so "account locked"
cannot confirm a username either. Admin locks stay global and indefinite.
Administrators are subject to the per-address cool-down like everyone else —
exempting them would leak which usernames are administrators — but since the
cool-down only ever binds one address, an admin is never locked out of their
own system.

### Frontend build-time variables

Read by Vite at build time via `import.meta.env`. They must be prefixed
`PUBLIC_` to be exposed to the client bundle, and must be set **when the
frontend is built** (not at server runtime) — in dev that means exporting them
before `npm run dev`; in production, before the `npm run build` step of the
Docker image.

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_SYNC_INTERVAL_MS` | `30000` | Heartbeat interval (ms) for the offline sync loop that flushes dirty notes and pulls server changes. Clamped to a minimum of 5000. |
| `PUBLIC_OFFLINE_NOTES_COUNT` | `50` | How many most-recent notes to mirror into IndexedDB for offline use (full body + tags, so they can be opened and edited offline). Starred notes are always mirrored on top of this count. Clamped to a minimum of 1. |

---

## Database

### Driver

`mattn/go-sqlite3` v1.14, CGO, FTS5 enabled via build tag.

### Migrations

Migrations live in `backend/internal/db/migrations/` as versioned SQL files (`000001_name.up.sql` / `000001_name.down.sql`) and are embedded into the binary via `//go:embed`. Applied automatically on startup; tracked in a `schema_migrations` table.

> `golang-migrate` was considered but skipped — its transitive dependency `go.uber.org/atomic` could not be fetched in the build environment. The custom runner is ~100 lines and covers all required behaviour.

### Schema

| Table | Purpose |
|---|---|
| `users` | User accounts — username, bcrypt password hash, salt, admin flag, `api_tokens_enabled` flag |
| `api_tokens` | Bearer API tokens — SHA-256 hash, `cnp_`-prefixed display prefix, scope, expiry, `last_used_at`, `revoked_at` |
| `sessions` | Login sessions — token ID, user reference, expiry timestamp |
| `notes` | The notes themselves — title, body (markdown), starred flag and starred-list position, archived/locked flags, per-user |
| `tags` | Tag definitions — name, per-user, unique per user |
| `note_tags` | Many-to-many join between notes and tags |
| `trash` | Soft-delete records — points to a note in `notes`, records when it was deleted (permanent deletion after 7 days) |
| `schema_migrations` | Migration tracking — records which `.up.sql` files have been applied |
| `notes_fts` | FTS5 virtual table mirroring `notes.title` + `notes.body`; kept in sync via INSERT/UPDATE/DELETE triggers |
| `notes_fts_data` | FTS5 internal: inverted index B-tree data |
| `notes_fts_config` | FTS5 internal: configuration metadata |
| `notes_fts_docsize` | FTS5 internal: per-document token counts |
| `notes_fts_idx` | FTS5 internal: segment index for fast prefix lookups |

The four `notes_fts_*` tables are managed entirely by SQLite — never written to directly.

Expired trash is purged once on every server startup and hourly thereafter. A
failed run is logged and retried at the next hourly interval.

### Importing exports

Settings can import ZIP archives produced by Crapnote's exporter, including
AES-256 password-protected exports. Import always creates new active notes for
the signed-in user; importing the same archive again creates another set rather
than overwriting or merging notes. Bundled images receive new IDs and stay
private to that user. Relative image links whose paths are absent from the ZIP
are preserved unchanged, including UUID-shaped filenames. The legacy format
cannot distinguish an ordinary relative link from a bundle removed by repacking
the ZIP; reliable missing-bundle detection needs an export manifest, tracked in
[#202](https://github.com/danpicton/crapnote/issues/202). No path-name heuristic
is used to reject those otherwise valid exports.

The export format does not contain restoration metadata. Imported notes are
therefore unlocked and unstarred, with fresh IDs and timestamps; tags
and archived state are not reconstructed.

Import accepts at most **100 MB compressed**, **2,000 ZIP entries**, and **200
MB decompressed** in total. The normal 10 MB per-image limit, 500-byte title /
500,000-byte body limits, and configured per-user image quota also apply.
Passwords are limited to 64 KB. Invalid paths, unsupported entries, corrupt
archives (including malformed AES metadata or missing data for listed ZIP
entries), and archives with no note entries are rejected before anything is
committed. Entirely removed/repacked bundle entries have the legacy limitation
above.

Only **one HTTP import per server process** is admitted at a time; other requests
receive a retryable 503 before their uploads are read. Each multipart upload has
an absolute **2-minute read deadline**, including boundary, file and password
reads; trickling bytes does not extend it. Expiry returns an actionable 408,
removes temporary files and releases admission for another import. The HTTP
connection/stream read deadline is cleared after a complete upload, before
archive processing. Response-writer wrappers must support read deadlines (or
`Unwrap`); import fails closed if deadline support is unavailable.
Compressed uploads are streamed to private temporary files and removed on
success or failure. Import
retains only ZIP metadata and one entry at a time, bounding both decompressed
entry buffers and the ZIP library's compressed AES authentication buffers.
Directory metadata is limited to 2 MB and checked before ZIP-reader allocation;
ZIP64 and multi-disk archives are unsupported (not needed within these limits).
The temporary directory needs room for one 100 MB upload.

The legacy exporter does not escape newlines in titles. Import uses the exported
filename to recover the title/body boundary when uniquely identifiable, but
rejects ambiguous boundaries rather than silently altering content. For example,
a trailing title newline and a leading body newline can produce identical ZIP
entries. Remove boundary blank lines or shorten the source title and re-export
if this error occurs. A lossless versioned format is tracked in
[#201](https://github.com/danpicton/crapnote/issues/201).

---

## Adding Go dependencies

`storage.googleapis.com` (the Go module proxy CDN) is unreachable in this environment. Use `GOPROXY=direct` to fetch from VCS hosts (GitHub, etc.) directly:

```bash
GOPROXY=direct GOTOOLCHAIN=local go get github.com/some/package@latest
```

Packages on non-GitHub hosts (e.g. `go.uber.org`, `golang.org/x/...`) must either be available in the local module cache or fetched via a reachable mirror.

---

## Authentication

- All `/api/*` routes except `POST /api/auth/login` require a valid session cookie
- Session cookie: `HttpOnly`, `Secure`, `SameSite=Strict`; stored server-side in the `sessions` table
- Passwords hashed with bcrypt cost=12; timing-safe dummy comparison on unknown usernames
- Logout deletes the session row immediately (reliable revocation)
- Admin users are seeded from `ADMIN_USERNAME`/`ADMIN_PASSWORD` env vars on first run

### Security headers

- Every response carries `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`
  and a `Content-Security-Policy`
- The CSP is assembled from two halves: the frontend build emits the resource
  directives (including a per-build hash for SvelteKit's inline bootstrap, so
  `script-src` needs no `'unsafe-inline'`) into `index.html` as a `<meta>` tag, and the
  Go middleware sends `frame-ancestors 'none'`, which browsers ignore in meta
- See [docs/csp.md](docs/csp.md) before changing either half — both policies are
  enforced at once, so the split is deliberate and nothing is duplicated

### Auth endpoints

```
POST  /api/auth/login    { username, password } → sets session cookie
POST  /api/auth/logout   clears cookie + deletes session row
GET   /api/auth/me       returns current user (requires auth)
```

---

## API tokens

For external clients (CLIs, scripts) that can't carry a session cookie. Every
`/api/*` route accepts either a session cookie **or** an `Authorization: Bearer`
header — bearer auth is checked first.

### Getting a token

1. Log in to the web UI and open **Settings → Developer**.
2. Admins can create tokens for themselves at any time. Non-admins must be
   enabled first — an admin toggles **API tokens** on for that user under
   **Settings → User management**.
3. Pick a name, a scope (`read` or `read_write`), and an expiry (default 90
   days; `-1` = never). The raw token is shown **exactly once** on creation
   with a `cnp_` prefix. Copy it immediately; it is stored only as a SHA-256
   hash and cannot be recovered.

### Using a token

```bash
CNP_TOKEN=cnp_xxx curl -H "Authorization: Bearer $CNP_TOKEN" \
  http://localhost:8080/api/notes
```

### CLI

A Go CLI wraps the API for shells and AI agents (module `cli/`, pure Go, no
CGO):

```bash
go install github.com/danpicton/crapnote/cli/cmd/crapnote@latest   # or: make build-cli
export CNP_TOKEN=cnp_xxx           # CRAPNOTE_URL defaults to http://localhost:8080
crapnote notes create --title "Idea" --body-file -   # body from stdin
crapnote search "quarterly report" --json            # FTS5, agent-friendly output
crapnote help                                        # command summary
crapnote help notes                                  # details for one command
crapnote version                                     # CLI version (also --json)
```

Every command takes `--json` (structured output, nothing else on stdout) and
returns distinct exit codes (0 ok · 2 usage · 3 auth · 4 forbidden · 5 not
found). See `docs/cli-plan.md` for the full surface.

### MCP server

The server has a built-in [MCP](https://modelcontextprotocol.io) endpoint at
`POST /mcp` (Streamable HTTP, stateless) authenticated with the same bearer
tokens. It exposes one tool per bearer-reachable API operation — token scopes
and the cookie-only restrictions below apply identically, because every tool
call is dispatched through the real API middleware:

```bash
claude mcp add --transport http crapnote http://localhost:8080/mcp \
  --header "Authorization: Bearer $CNP_TOKEN"
```

See `docs/mcp.md` for the tool surface and how API/CLI/MCP are kept aligned
via the registry in `backend/internal/apispec` and `docs/api-contract.json`.

Because the CLI lives in a Go submodule (`cli/`), its releases are tagged
`cli/vX.Y.Z` — `make release` pushes one alongside each root `vX.Y.Z` tag.
`go install` maps the module's versions to those prefixed tags, so `@latest`
and pinned installs like `@v1.1.1` resolve to real releases. If
`crapnote version` prints a `v0.0.0-<date>-<commit>` pseudo-version, the
binary was installed before the prefixed tag existed; reinstall with
`@latest`.

### Scopes and restrictions

| Scope | Reads | Writes | Admin routes | Creating more tokens |
|---|---|---|---|---|
| `read` | ✅ | ❌ (403) | ❌ (403) | ❌ (403) |
| `read_write` | ✅ | ✅ | ❌ (403) | ❌ (403) |

A few rules are enforced regardless of scope, to limit the blast radius of a
leaked token:

- **Admin routes (`/api/admin/*`) are never reachable via bearer auth**, even
  when the token belongs to an admin. Admin actions require a cookie session.
- **Creating new tokens requires a cookie session** — a leaked token cannot
  mint more tokens and extend its own foothold.
- Revoking an admin's `api_tokens_enabled` flag for a non-admin user
  invalidates their outstanding tokens on the next verify.

### Lifecycle

- **Expiry**: configurable per-token; default 90 days.
- **Revocation**: per-token or revoke-all, either from the UI or via
  `DELETE /api/tokens/{id}` / `POST /api/tokens/revoke-all`.
- **Last-used tracking**: updated asynchronously via a buffered channel so
  verification stays off the hot path; drops on overflow rather than blocking.
- **Rate limiting**: a dedicated per-IP limiter (see `BEARER_RATE_*` env vars
  above) applies to any request carrying an `Authorization` header, whether or
  not the token ends up valid.

### Token endpoints

```
GET     /api/tokens              list your own tokens (no raw secrets)
POST    /api/tokens              create a token — cookie session only
DELETE  /api/tokens/{id}         revoke one of your tokens
POST    /api/tokens/revoke-all   revoke all of your tokens

PATCH   /api/admin/users/{id}/api-tokens    admin toggle {"enabled": bool}
```

---

## Docker

Multi-stage build: Node (frontend) → Go/gcc (backend + CGO + go:embed) → `distroless/cc` (final).

```bash
docker build -t crapnote .
docker run -p 8080:8080 \
  -e ADMIN_USERNAME=admin \
  -e ADMIN_PASSWORD='<strong password — seeded into the DB on first run>' \
  -v $(pwd)/data:/data \
  crapnote
```

For local dev with observability stack (Prometheus, Loki, Grafana).
`ADMIN_PASSWORD` (app admin) and `GRAFANA_PASSWORD` (Grafana admin) must be
set — compose fails closed rather than shipping default credentials:

```bash
cd deploy && ADMIN_PASSWORD='...' GRAFANA_PASSWORD='...' docker compose up
```

### Image releases and updates

Pushing a `vX.Y.Z` tag publishes `ghcr.io/danpicton/crapnote:X.Y.Z` (plus
`vX.Y.Z` and `latest`). Deploy the `X.Y.Z` tag: the release workflow refuses to
publish a version twice, so it never changes. Other tag formats are rejected.

Cut a release from an up-to-date `main` (needs an authenticated `gh`):

```bash
make release BUMP=patch       # or minor / major; lower parts reset to 0
make release VERSION=3.0.0    # or name the version
```

It shows the new version and asks before pushing. It refuses if CI hasn't passed
for the commit, because pushing a tag doesn't run the tests.

- **Dependabot** opens weekly PRs for Go, npm, Docker and GitHub Actions
  updates. Base images are pinned by digest, so rebuilds get a PR too.
- **Trivy** (`.github/workflows/image-scan.yml`) scans the image built from each
  PR, and the published `latest` weekly or on demand. It fails on HIGH or
  CRITICAL vulnerabilities that have a fix. If the weekly scan fails, merge the
  fix and cut a new release.

---

## Kubernetes

Manifests in `deploy/k8s/`. Single replica required (SQLite single-writer constraint).

- `deployment.yaml` — liveness + readiness probes on `GET /api/health`
- `service.yaml`
- `ingress.yaml` — Traefik `IngressRoute` with TLS (update `Host(...)` rule)
- `pvc.yaml` — 1Gi PVC for the SQLite file at `/data/notes.db`
- `secret.yaml` — template only; populate with `kubectl create secret`

---

## TDD conventions

- Backend: `go test -tags sqlite_fts5 ./...` — real in-memory SQLite for all repository/service tests, `httptest` for handler tests; no mocks
- Frontend: Vitest + `@testing-library/svelte` with jsdom; `resolve.conditions: ['browser']` required for Svelte 5 client-side mounting
- Order per feature: migration → repository test → repository → service test → service → handler test → handler → frontend component test → component
