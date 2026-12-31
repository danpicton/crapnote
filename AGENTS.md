
  ## How we work

  - **TDD.** Use the `tdd` skill (red-green-refactor): write a failing test first, make it pass, then refactor.
  - The highest-value test seams are the pure layers: frontend logic modules in `frontend/src/lib/` (note ordering,
    offline sync/actions, previews, sharing) and the extension's browser-agnostic `src/core/`.
  - Backend tests run against a real in-memory SQLite database (`repository_test.go` → `service_test.go` →
    `handler_test.go` via `httptest`), not mocked repositories. Mock only true external boundaries (network, browser APIs).
  - Reserve Playwright E2E tests (`e2e/`) for full-stack user flows.

  ## Issues and PRs

  Follow [docs/issue-pr-guidelines.md](docs/issue-pr-guidelines.md) and the templates in `.github/` — location-prefixed titles,
  checkable acceptance criteria, explicit out-of-scope, named test plan.

## Dependency constraints

- With Milkdown 7.20, keep `prosemirror-model` below 1.25.12 (locked at 1.25.8 in `frontend/package-lock.json`). Later
  versions reject the string `spread` attribute Milkdown 7.20 sets on lists, so copying a list produces `<br />`.
  Updating `prosemirror-view`, or running `npm audit fix`, can pull one in.
- Milkdown 7.24 accepts the newer `prosemirror-model`, but changes output the tests pin: `-` tight lists instead of `*`
  loose ones, and an empty `href` instead of none on unsafe links. Treat that upgrade as its own piece of work.
- The tests in `frontend/src/lib/milkdown/` catch both.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the five default triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

Use one root glossary and system-wide ADRs. See `docs/agents/domain.md`.
