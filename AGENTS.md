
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

- Milkdown decides the Markdown that notes are saved and copied as, so an update can rewrite stored notes. Since 7.27 a
  list keeps the marker (`-`, `*`, `+`) and spacing it was stored with; 7.20 rewrote every bullet list as a loose `*` list.
- Milkdown renders unsafe links with an empty `href`. `safeLinkMarkSchema` in `frontend/src/lib/milkdown/link.ts` removes
  the attribute, because an empty `href` still links to the current page.
- The tests in `frontend/src/lib/milkdown/` and `e2e/tests/editor-copy.spec.ts` catch both.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the five default triage labels. See `docs/agents/triage-labels.md`.

### Domain docs

Use one root glossary and system-wide ADRs. See `docs/agents/domain.md`.
