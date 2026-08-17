---
description: Run scoped ThreadSage tests ($1 = api|web|e2e|all)
agent: build
---

Run tests for the specified scope ($ARGUMENTS or $1; default: api):

- `api` → `pnpm --filter @threadsage/api test`
- `web` → `pnpm --filter @threadsage/web test`
- `e2e` → `PLAYWRIGHT_WEB_SERVER=1 pnpm --filter @threadsage/web test:e2e`
- `all` → first `pnpm --filter @threadsage/api test`, then web, then e2e

Report failures with file paths, line numbers, and error messages.
Do not fix failures unless asked — just report.
