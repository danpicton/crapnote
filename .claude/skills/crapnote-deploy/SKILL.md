---
name: crapnote-deploy
description: >-
  Deployment and infrastructure for CrapNote — Dockerfile, docker-compose, Kubernetes manifests,
  and observability stack. Use when working on deploy/, Dockerfile, k8s manifests, Prometheus,
  Grafana, Loki, Alloy config, or any deployment/infrastructure changes.
---

# CrapNote Deployment

## Dockerfile

Multi-stage build: node build (frontend) → go build (backend) → distroless runtime.

## Docker Compose

`deploy/docker-compose.yml` runs the full stack locally:
- App (CrapNote)
- Prometheus (`deploy/prometheus.yml`)
- Loki (log aggregation)
- Grafana (dashboards)
- Alloy (`deploy/alloy-config.alloy` — log/metric collection)

## Kubernetes

Manifests in `deploy/k8s/`:
- `deployment.yaml` — single-replica (SQLite single-writer constraint)
- `service.yaml` — ClusterIP
- `ingress.yaml` — Traefik IngressRoute
- `pvc.yaml` — persistent volume for SQLite data
- `secret.yaml` — credentials (do not read this file)

## Releases

The operator cuts releases from an up-to-date `main`, as GitHub only lets a repository admin create `v*` tags:

```
make release BUMP=major|minor|patch   # or VERSION=X.Y.Z
```

This pushes two tags together: `vX.Y.Z`, which publishes the image, and `cli/vX.Y.Z`, which `go install` reads
because the CLI is a Go module in a subfolder. Do not push either tag by hand: without its `cli/` twin, a release
leaves `go install @latest` on the previous version.

## Environment variables

The server's env vars are listed in the README table, and every one of them is
passed through by `deploy/docker-compose.yml` and `deploy/k8s/deployment.yaml`.
When adding a new `os.Getenv` call to `backend/cmd/server/main.go`, add it to
both manifests and the README table, and give it an entry in
`serverEnvDefaults` in `main.go` (derive the value from the constant the code
actually applies, never a literal copy). `backend/cmd/server/env_coverage_test.go`
enumerates the vars from the source and fails otherwise; it also checks the
manifests and the README against `serverEnvDefaults`, so changing a compiled-in
default fails until the manifests and docs follow. Record any deliberate
difference in `deliberateDefaultOverrides`, keyed by (manifest, var).

## Key Constraints

- SQLite means single-writer — do not scale replicas beyond 1 unless migrating to PostgreSQL.
- The PVC must persist across pod restarts to retain data.
- The distroless base image has no shell — debug via logs or ephemeral containers.
