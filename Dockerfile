# Stage 1 — Frontend build
FROM node:22.24.0-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2 — Backend build (CGO required for go-sqlite3)
FROM golang:1.27.5-bookworm@sha256:d545147393d9f53226bb60624f0f53a6173493c9d3eb456ec800e15b9152036e AS backend-builder
WORKDIR /app/backend
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev libsqlite3-dev && rm -rf /var/lib/apt/lists/*
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
ARG VERSION=dev
# Copy frontend build output into the go:embed target directory (must be after COPY backend/ to avoid .gitkeep overwrite)
COPY --from=frontend-builder /app/frontend/build ./cmd/server/ui/build/
RUN CGO_ENABLED=1 GOOS=linux go build -tags sqlite_fts5 -ldflags "-X main.version=${VERSION}" -o /app/server ./cmd/server

# Stage 3 — Final image (needs libc for CGO binary)
FROM gcr.io/distroless/cc-debian13:nonroot@sha256:147226966a55b5d45e282d5c504872f2b0abcc2ef2a3a7eba44f8e175f872bdd
COPY --from=backend-builder /app/server /server
EXPOSE 8080
ENTRYPOINT ["/server"]
