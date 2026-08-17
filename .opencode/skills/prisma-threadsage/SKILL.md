---
name: prisma-threadsage
description: Use when running prisma migrations, generating client, or editing the Prisma schema. Do NOT regenerate npm lockfile or use npm/yarn for prisma.
---

# Prisma in ThreadSage monorepo

## Commands (from repo root)
```bash
pnpm --filter @threadsage/api exec prisma generate
pnpm --filter @threadsage/api prisma:migrate
```

## Schema
- Location: `apps/api/prisma/schema.prisma`
- Generated client: lives in `node_modules` (gitignored)

## Rules
- NEVER run `npx prisma` directly — use `pnpm --filter @threadsage/api exec prisma`
- NEVER regenerate `apps/api/package-lock.json` (npm). This repo uses pnpm.
- After schema change: `migrate` then `generate`
- Published client rebuilding: `prisma generate` is sufficient
