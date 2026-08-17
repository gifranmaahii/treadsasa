# ThreadSage — Social Media Manager for Threads by Meta

> **Status:** MVP Development  
> **Stack:** Next.js 16 · NestJS 11 · Prisma 7 · PostgreSQL · BullMQ · Redis · MinIO  
> **Monorepo:** pnpm workspaces + Turborepo

SaaS platform for managing **Threads by Meta** accounts: analytics, LLM drafts, scheduling, media library, and CSV export.

---

## Features (MVP)

| Area | Capability |
|------|------------|
| **Auth** | Meta Threads OAuth 2.0 + NextAuth session + Nest JWT |
| **Dashboard** | Overview metrics (followers, engagement) |
| **Content** | Composer, drafts, manual publish |
| **Schedule** | Calendar + BullMQ delayed publish |
| **Media** | Upload to S3-compatible storage (MinIO locally) |
| **LLM** | OpenAI-compatible post generation |
| **Export** | Insights CSV |

---

## Project structure

```
threadsage/
├── apps/
│   ├── web/          # Next.js 16 App Router (@threadsage/web) — :3000
│   └── api/          # NestJS 11 REST + workers (@threadsage/api) — :4000
├── packages/
│   └── shared/       # Shared types + THREADS_LIMITS
├── docker/           # Full-stack Dockerfiles + alternate compose
├── docs/             # PRD, architecture, QA report
├── docker-compose.yml     # Local infra only (Postgres, Redis, MinIO)
├── .env.example
├── opencode.json       # OpenCode config (permissions, MCP, watcher)
├── AGENTS.md           # Guide for AI coding agents
└── .opencode/          # OpenCode extensions
    ├── agents/         # Specialist reviewers (@api-reviewer, @web-reviewer, @security)
    ├── commands/       # Slash commands (/test, /lint, /review, /oauth-check, /ship)
    └── skills/         # Auto-loaded domain skills (threads-limits, prisma, oauth)
```

| Process | Default port | Notes |
|---------|--------------|--------|
| Web | **3000** | `NEXT_PUBLIC_API_URL` → API |
| API | **4000** | Global prefix `api/v1` |
| Postgres | **5433** → 5432 | Root compose |
| Redis | **6379** | BullMQ |
| MinIO API | **9000** | S3-compatible |
| MinIO console | **9001** | Bucket admin UI |

---

## Prerequisites

| Tool | Version / notes |
|------|-----------------|
| **Node.js** | **22+** (CI uses 22) |
| **pnpm** | **11.3.0** — enable with `corepack enable` |
| **Docker** + Compose | Postgres 16, Redis 7, MinIO |
| **Git** | Clone this repo |

**Optional (feature-dependent):**

- [Meta / Threads developer app](https://developers.facebook.com/) — real login & publish
- LLM API key (OpenAI-compatible) — content generation
- Public tunnel (ngrok, Cloudflare Tunnel, etc.) — Meta must fetch media URLs (localhost MinIO is not enough for production-like publish)

**Do not use npm or yarn** in this monorepo (lockfile is `pnpm-lock.yaml` only).

---

## Local setup

### 1. Install dependencies

```bash
corepack enable
pnpm install
```

### 2. Environment file

```bash
cp .env.example .env
```

Generate secrets (use the **same** value for NextAuth and Nest JWT):

```bash
openssl rand -base64 32   # → NEXTAUTH_SECRET and AUTH_SECRET
openssl rand -base64 32   # → ENCRYPTION_KEY (token encryption at rest)
```

Edit `.env` and set at least:

- `DATABASE_URL` — must match root compose (see below)
- `NEXTAUTH_SECRET` / `AUTH_SECRET` — **identical**
- `ENCRYPTION_KEY`
- `NEXTAUTH_URL=http://localhost:3000`
- `NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1`
- `CORS_ORIGIN=http://localhost:3000`

**Env loading tip:** Nest `ConfigModule` and Prisma load `.env` relative to the **API package cwd** (`apps/api`). Next.js loads from `apps/web` (and parents). Safest for local:

```bash
# after editing root .env
ln -sf ../../.env apps/api/.env
ln -sf ../../.env apps/web/.env
```

(Or copy the file into both app directories.)

### 3. Start infrastructure (recommended)

Use the **root** compose so ports and DB name match `.env.example`:

```bash
docker compose up -d
```

This starts:

| Service | Host | Credentials / notes |
|---------|------|---------------------|
| Postgres | `localhost:5433` | user `threadsage`, password `changeme`, DB `threadsage` |
| Redis | `localhost:6379` | no password |
| MinIO | `localhost:9000` | `minioadmin` / `minioadmin` |
| MinIO console | http://localhost:9001 | same credentials |

Default `DATABASE_URL`:

```text
postgresql://threadsage:changeme@localhost:5433/threadsage
```

**Do not mix** root compose with `docker/docker-compose.yml` without rewriting env: the docker/ stack uses different ports (`5435`, `6380`, `9002`…), DB name `socmed_manager`, and builds API/web/worker images.

### 4. MinIO bucket

The API does **not** create the bucket automatically.

1. Open http://localhost:9001  
2. Login: `minioadmin` / `minioadmin`  
3. Create bucket **`threadsage-media`** (name must match `S3_BUCKET`)  
4. For local previews, set a public/read policy on the bucket if needed  

`S3_PUBLIC_URL` defaults to `http://localhost:9000/threadsage-media`.

### 5. Prisma client + migrations

```bash
pnpm --filter @threadsage/api exec prisma generate
pnpm --filter @threadsage/api prisma:migrate
```

Ensure `DATABASE_URL` is available to the API package (root symlink or `apps/api/.env`).

### 6. Run API + web

```bash
pnpm dev
```

Turborepo starts both apps in watch mode.

| Check | URL |
|-------|-----|
| Web | http://localhost:3000 |
| API health | http://localhost:4000/api/v1/health |
| MinIO console | http://localhost:9001 |

### 7. Background workers (scheduling / publish)

`pnpm dev` runs the **HTTP API**, not the BullMQ worker process. For scheduled posts, analytics jobs, and media status polling:

```bash
pnpm --filter @threadsage/api build
pnpm --filter @threadsage/api start:worker
```

Workers: publisher, analytics, media-status (`apps/api/src/workers/`).

---

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | Postgres connection string |
| `REDIS_HOST` / `REDIS_PORT` | Yes | BullMQ / Redis |
| `NEXTAUTH_URL` | Yes | e.g. `http://localhost:3000` |
| `NEXTAUTH_SECRET` | Yes | Session + Nest JWT secret |
| `AUTH_SECRET` | Yes* | Same as `NEXTAUTH_SECRET` (*web prefers this) |
| `ENCRYPTION_KEY` | Yes | Encrypt OAuth tokens in DB |
| `PORT` | No | API port (default `4000`) |
| `NEXT_PUBLIC_API_URL` | Yes (web) | e.g. `http://localhost:4000/api/v1` |
| `CORS_ORIGIN` | Yes | e.g. `http://localhost:3000` |
| `THREADS_CLIENT_ID` / `THREADS_CLIENT_SECRET` | For OAuth | Meta app credentials (API) |
| `AUTH_THREADS_CLIENT_ID` / `AUTH_THREADS_CLIENT_SECRET` | For OAuth | Web; falls back to `THREADS_*` |
| `THREADS_SCOPES` | No | Default scopes in `.env.example` |
| `THREADS_WEBHOOK_VERIFY_TOKEN` | Webhooks | Meta webhook verify |
| `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` | LLM feature | OpenAI-compatible API |
| `S3_ENDPOINT` / `S3_ACCESS_KEY` / `S3_SECRET_KEY` | Media | MinIO/S3 |
| `S3_BUCKET` / `S3_PUBLIC_URL` / `S3_REGION` | Media | Defaults for local MinIO |

Full template: [`.env.example`](./.env.example). **Never commit** `.env` or real secrets.

---

## Meta Threads OAuth (local login)

1. Create a Meta app with the **Threads** product.  
2. Set OAuth redirect URI to:

   ```text
   http://localhost:3000/api/auth/callback/threads
   ```

3. Copy App ID / secret into `.env` (`THREADS_*` and/or `AUTH_THREADS_*`).  
4. Scopes (default):

   ```text
   threads_basic,threads_content_publish,threads_read_replies,threads_manage_replies,threads_manage_insights,threads_delete
   ```

5. Restart web/API after env changes.

Without valid Meta credentials, the UI may load but **login with Threads will fail**.

---

---

## Full local MVP

After completing all setup steps above, the full local MVP flow is:

1. **Infra up** — `docker compose up -d` (Postgres, Redis, MinIO)
2. **Prisma** — `pnpm --filter @threadsage/api exec prisma generate && pnpm --filter @threadsage/api prisma:migrate`
3. **API + web** — `pnpm dev` (Turborepo starts both on :4000 and :3000)
4. **Workers** — In a separate terminal: `pnpm --filter @threadsage/api build && pnpm --filter @threadsage/api start:worker` (enables scheduled publish, analytics fetching, media status)
5. **Public tunnel** (for media publish) — `ngrok http 9000`, set `S3_PUBLIC_URL` to the tunnel URL in `.env`

### End-to-end capabilities

| Layer | What works |
|-------|------------|
| **Auth** | Threads OAuth via NextAuth → JWT session → Nest API |
| **OAuth bridge** | Token encrypted in `Account` table via `POST /auth/threads/link` |
| **API** | All modules served under `:4000/api/v1/` (health, auth, accounts, posts, schedule, media, LLM, analytics, export, webhooks) |
| **Workers** | Publisher (publish/schedule), analytics-fetch, media-status via BullMQ + Redis |
| **FE pages** | Dashboard, Content, Calendar, Media, Settings, Export, Replies — all hit live API or empty-state API (no hard-coded mock datasets) |
| **Tooling** | `nest-cli.json` present; `pnpm build/lint/test` green |

### Known remaining gaps

See [`docs/QA-REPORT.md`](./docs/QA-REPORT.md) for full detail. Key items:

- Media publish requires `S3_PUBLIC_URL` reachable by Meta (tunnel or real S3)
- MinIO bucket must be created manually (console at http://localhost:9001)
- Workers are a separate process (not part of `pnpm dev`)

---

## Useful commands

```bash
# Dev / build
pnpm dev
pnpm --filter @threadsage/api build
pnpm --filter @threadsage/web build

# Lint / unit tests
pnpm lint
pnpm test
pnpm --filter @threadsage/api test          # Jest
pnpm --filter @threadsage/web test          # Vitest

# E2E smoke (Playwright — login page + unauth redirect; no real Meta OAuth)
PLAYWRIGHT_WEB_SERVER=1 pnpm --filter @threadsage/web test:e2e

# Prisma
pnpm --filter @threadsage/api exec prisma generate
pnpm --filter @threadsage/api prisma:migrate

# Worker (after api build)
pnpm --filter @threadsage/api start:worker
```

CI mirror: [`.github/workflows/ci.yml`](./.github/workflows/ci.yml).

---

## Full-stack Docker (optional)

```bash
# Requires a filled root .env; ports differ from root infra compose
docker compose -f docker/docker-compose.yml up --build
```

Maps roughly: API `4001`, web `3001`, Postgres `5435`, Redis `6380`, MinIO `9002/9003`. Update `DATABASE_URL`, Redis, and S3 env to match **that** network/ports (or prefer root compose + local `pnpm dev` for day-to-day work).

---

## Domain limits (do not violate)

- Threads post text: **max 500 characters** (`packages/shared` → `THREADS_LIMITS`)
- Media: jpeg/png/gif, video mp4, **max 100MB**
- OAuth tokens: encrypt with `ENCRYPTION_KEY` before DB write

---

## Troubleshooting

| Symptom | What to check |
|---------|----------------|
| Prisma / DB connection errors | Postgres up on **5433**; `DATABASE_URL` user/db `threadsage`; env visible under `apps/api` |
| API starts but Redis/queue fails | `docker compose ps`; `REDIS_HOST=localhost`, `REDIS_PORT=6379` |
| `nest start` / API dev fails | `nest-cli.json` missing or corrupted; see `docs/QA-REPORT.md` |
| Upload / S3 errors | MinIO running; bucket `threadsage-media` exists; `S3_*` match console |
| Media publish to Threads fails | Meta cannot reach `localhost` URLs — use a public tunnel or real S3 |
| Login / JWT 401 | `NEXTAUTH_SECRET` === `AUTH_SECRET`; both web and API loaded the same secret |
| Wrong DB/ports after “compose up” | You may have used `docker/docker-compose.yml` — align `.env` or switch to root compose |
| Dashboard/calendar look empty | Account has no data yet (create & publish first) |

---

## Known MVP gaps

See [`docs/QA-REPORT.md`](./docs/QA-REPORT.md) for detail. Highlights:

- `packages/config` referenced in older notes — **not present** (only `packages/shared`)  
- Worker not part of `pnpm dev`  
- MinIO bucket not auto-provisioned  
- Media publish requires public `S3_PUBLIC_URL` (tunnel or real S3)  

---

## Documentation

| Doc | Description |
|-----|-------------|
| [docs/PRD.md](./docs/PRD.md) | Product requirements |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Technical architecture |
| [docs/QA-REPORT.md](./docs/QA-REPORT.md) | Code review / known issues |
| [AGENTS.md](./AGENTS.md) | Conventions for AI agents |

---

## License

Private / unlicensed MVP — rights reserved by the project owner unless otherwise stated.
