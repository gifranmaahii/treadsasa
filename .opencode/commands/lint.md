---
description: Lint ThreadSage packages ($1 = api|web|all)
agent: build
---

Run lint for the specified scope ($ARGUMENTS or $1; default: all):

- `api` → `pnpm --filter @threadsage/api lint`
- `web` → `pnpm --filter @threadsage/web lint`
- `all` → both

Fix clear lint issues automatically; ask before non-trivial changes.
