# ThreadSage — Agent Guide

## Apapun inputnya, output selalu gunakan bahasa indonesia

Instructions for AI coding agents. Human overview lives in `README.md`. Product/architecture detail: `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/QA-REPORT.md`.

**Source of truth for agent guidance is this file.** Prefer updating `AGENTS.md` over scattering rules into tool-specific configs.

## Project

SaaS social media manager for **Threads by Meta** (MVP).

| Path              | Role                                                    |
| ----------------- | ------------------------------------------------------- |
| `apps/web`        | Next.js 16 App Router UI (`@threadsage/web`)            |
| `apps/api`        | NestJS 11 REST API + BullMQ workers (`@threadsage/api`) |
| `packages/shared` | Shared types + `THREADS_LIMITS` (`@threadsage/shared`)  |
| `docker/`         | Dockerfiles + full-stack compose                        |
| `docs/`           | PRD, architecture, QA report                            |

- **Package manager:** pnpm only (`packageManager: pnpm@11.3.0`). Never npm or yarn (corrupts lockfile).
- **Orchestration:** Turborepo (`pnpm dev` / `build` / `lint` / `test`).
- **API:** global prefix `api/v1`, default port **4000**.
- **Web:** default port **3000**, calls API via `NEXT_PUBLIC_API_URL`.

## Setup

```bash
pnpm install
cp .env.example .env   # never commit .env
docker compose up -d   # root compose: Postgres :5433, Redis :6379, MinIO :9000
pnpm --filter @threadsage/api exec prisma generate
pnpm --filter @threadsage/api prisma:migrate
pnpm dev
```

**Compose note:** root `docker-compose.yml` (DB `threadsage`, host port 5433) differs from `docker/docker-compose.yml` (DB `socmed_manager`, ports 5435/6380/…). Match `.env` to the compose you start. Prefer root compose for local infra-only.

**Jangan jalankan API dua cara sekaligus:** pilih salah satu — `pnpm dev` (watch, utk development) ATAU `node dist/main.js` (build). Menjalankan keduanya → `EADDRINUSE :4000` (proses kedua crash). Worker tetap `node dist/workers/main` (tanpa watch, restart manual setelah build).

## Commands (prefer scoped)

```bash
# Dev / build
pnpm dev
pnpm --filter @threadsage/api build
pnpm --filter @threadsage/web build

# Lint / test (suites are thin — do not assume full coverage)
pnpm --filter @threadsage/api lint
pnpm --filter @threadsage/web lint
pnpm --filter @threadsage/api test          # Jest *.spec.ts
pnpm --filter @threadsage/web test          # Vitest run

# Prisma (from repo root)
pnpm --filter @threadsage/api exec prisma generate
pnpm --filter @threadsage/api prisma:migrate
```

CI mirror: `.github/workflows/ci.yml` (install → prisma generate → **test** → api build → web build).

```bash
# Unit tests
pnpm test                                    # turbo: api Jest + web Vitest
pnpm --filter @threadsage/api test
pnpm --filter @threadsage/web test           # vitest run (CI)
pnpm --filter @threadsage/web test:watch

# E2E smoke (Playwright — login page + unauth redirect; no Meta OAuth)
PLAYWRIGHT_WEB_SERVER=1 pnpm --filter @threadsage/web test:e2e
# or: pnpm dev (web up) then pnpm test:e2e
```

## Architecture map

**API modules** (`apps/api/src/modules/`): `auth`, `accounts`, `posts`, `schedule`, `media`, `llm`, `analytics`, `export`, `webhooks`, `threads`, `health`.

**Workers** (`apps/api/src/workers/`): publisher, analytics, media-status (entry `main.ts`).

- **Calendar content**: window data mengikuti `visibleMonth` (jangan kembalikan fetch mount-only); prefill tanggal via `/content?date=YYYY-MM-DD` (`Composer initialDate`); reschedule = `PATCH /schedule/:id`, publish-now = `POST /schedule/:id/publish-now` (endpoint sudah ada — jangan buat baru); DnD reschedule = HTML5 native (`[data-day]` di `ui/calendar.tsx`, tanpa lib dnd); `min-w-0` di kolom flex `layout.tsx` wajib dipertahankan (anti overflow mobile).
**Web routes:** `(auth)/login`, `(dashboard)/{dashboard,content,calendar,media,export,settings}`. `/replies` = **log webhook mentah (dev/debug)** — TIDAK ada di sidebar nav (jangan tambahkan ke nav; bukan inbox balasan — event `reply` hanya utk balasan akun sendiri & butuh App Review Meta). NextAuth route: `app/api/auth/[...nextauth]`.

**Key files:**

- Prisma schema: `apps/api/prisma/schema.prisma`
- FE HTTP client: `apps/web/src/lib/api-client.ts`
- Domain limits: `packages/shared/src/constants/threads-limits.ts`
- Auth encryption: `apps/api/src/modules/auth/encryption.service.ts`
- OAuth callback route: `apps/web/src/app/api/auth/threads/callback/route.ts`

`@threadsage/shared` is not yet wired into apps packages — prefer importing shared types/limits instead of duplicating magic numbers.

## Auth model

Login is **email + password** (NextAuth Credentials provider + NestJS JWT). Threads OAuth is **connect-only** — used to link Threads accounts in Settings, not as a login identity.

- `POST /auth/register` creates User with `passwordHash`
- `POST /auth/login` validates credentials → returns JWT
- NextAuth calls Nest login via `authorize` in Credentials provider
- JWT `sub` = User cuid (not Threads ID)
- **Threads OAuth flow (Phase 4 — Nest-native):** `GET /auth/threads` (Bearer) → `{ url }` → `window.location.href = url` → Meta → `/api/auth/threads/callback` → Nest callback → `/settings?connected=1`
  - Signed HMAC state prevents tampering/replay
  - No NextAuth OAuth provider involved — session is never rewritten
  - Redirect URI: `{NEXTAUTH_URL}/api/auth/threads/callback` (didaftarkan di Meta App Console)
- Soft cap: `MAX_THREADS_ACCOUNTS` env var, default **20** for dev
- No email:password/cookie import (permanently out of scope)
- No Threads-as-login-identity (login page is email/password form only)

## Dev runbook (post-setup)

After `pnpm dev` is running:

1. Go to `http://localhost:3000/register` — create user (email + password, min 8 chars)
2. Go to `http://localhost:3000/login` — sign in with credentials
3. Dashboard loads — click **Settings** → **Connect Threads Account**
4. Full-page OAuth redirect to Meta — authorize with a Threads account
5. You're redirected back to Settings → account appears in the list
6. Repeat steps 3–5 for additional accounts (up to cap 20)
7. Switch active account via the account selector in the header

**Multi-tester**: Each tester repeats steps 1–6 with their own email.

## Hard rules

Berlaku untuk **semua** coding agent (OpenCode, Reasonix, Antigravity, dll). **Source of truth = file ini.** `REASONIX.md` dan `ANTIGRAVITY.md` adalah **symlink ke `AGENTS.md`** — jangan buat salinan/mirror terpisah.

### Package & tooling
- **pnpm only** (`packageManager: pnpm@11.3.0`). Never `npm` / `yarn` install (korup lockfile). Jangan regenerate `apps/api/package-lock.json`.
- Jangan invent library tanpa cek `package.json` yang ada.
- Match local style: API often single quotes; web often double quotes. No drive-by comment spam.
- Nest: module/controller/service; global ValidationPipe whitelist. Next: App Router; mark client components with `"use client"`; reuse `components/ui` (shadcn-style).

### Domain Threads
- **Threads text max 500 characters** (`THREADS_LIMITS.MAX_TEXT_LENGTH`, Prisma `@db.VarChar(500)`). Do not use UI `maxLength={600}` or allow longer posts.
- Media: images jpeg/png/gif, video mp4, max **100MB** (`THREADS_LIMITS`).
- Media attach post: prefer **`mediaIds[]`** (PRD); jangan menambah jalur `mediaUrls` baru di BE. Lihat Known gaps.
- **JANGAN tambah QueueScheduler (BullMQ v5):** `QueueScheduler` dihapus sejak BullMQ **v2.0.0** (changelog resmi: "removed since it is not necessary anymore. Delayed jobs are now handled... without the need of a separate process") — TIDAK diekspor di 5.81.3 (`undefined`; `import { QueueScheduler }` = error build). Delayed jobs dipindah ke waiting OTOMATIS oleh Worker (built-in). Delayed score disimpan sebagai `(dueMs * 4096)` — normal di BullMQ 5.81, worker membaca konsisten. Kalau post terjadwal "tidak terpublish", cek: (1) worker STALE (build + restart `node dist/workers/main` — kode worker TIDAK auto-reload; penyebab paling umum), (2) delayed jobs yang belum due (pre-gen horizon = normal, bukan bug). Verifikasi sehat: `ZRANGEBYSCORE bull:post-publish:delayed -inf (($(date +%s)000*4096)` kosong (tidak ada job due-lewat nangkring).
- **Double-post saat config automation diubah (anti-regresi):** (1) `runSlot` me-revalidasi `slotTime` vs `preferredTimes`/`postsPerDay` TERBARU — slot lama (job zombie `ai-auto-undefined-*` peninggalan kode lama yg kehilangan `accountId`, atau jadwal yg diubah user) → `skipped: 'slot_obsolete'`, tidak generate; (2) `cancelAccountJobs` (worker + `automation.service`) memakai `shouldCancelJob()` (`workers/job-cancel.ts`) — selain prefix `ai-auto-{accountId}-`, juga cocokkan `ai-*-undefined-*` via `data.automationId`; (3) `upsert()` saat `preferredTimes`/`postsPerDay`/`timezone` berubah → batalkan job lama + ScheduledPost PENDING yg slotnya tak cocok (post→DRAFT, ScheduledPost→CANCELLED, publish job dihapus) sebelum refill ulang. Jangan regress ke filter `status: 'SCHEDULED'` saja (race dgn `publish:auto` bikin post ganda — pakai `{ not: 'DRAFT' }`). |
- **Worker = tipis (ADR-0009) — learning/refill/run-slot JANGAN kembali ke worker:** `ai-automation.worker` hanya orkestrasi queue (~218 baris): refill/run-slot → `RefillScheduleUseCase`/`RunSlotUseCase`, learning-daily → `LearningDailyUseCase` (tulis AiLearningRun + append learningNotes via ports, batch metrics, anti prompt-echo). Jangan pindahkan domain logic balik ke worker; tambah logic lewat use case + port.
- **Residuals completion (ADR-0014):** persona CRUD HANYA lewat `PersonaUseCases` (ports) — service lama dihapus; analytics path 'post' lewat `AnalyticsUseCase.runPost` (tidak ada dead copy di worker); trending HANYA lewat `RefreshTrendingUseCase` (TrendingService dihapus); posts tanpa `createThread` (schedule pakai helper enqueue); `ThreadsService` dihapus. Jangan hidupkan kembali service/worker lama.
- **Full-codebase hardening (ADR-0015):** enqueue publish & analytics HANYA lewat `QueuePort` (jobId `analytics-daily-{id}-{dateKey}` — jangan enqueue manual). Webhooks: mapping 5 tipe + HMAC X-Hub-Signature-256 (THREADS_WEBHOOK_SECRET); unknown di-log bukan drop. Auth: OAuth state constant-time + secret WAJIB (env validation NEXTAUTH_SECRET/DATABASE_URL/REDIS_HOST saat boot; tanpa fallback kosong). Persona write HANYA via port (jangan prisma.aiPersona.create/update di service). Health cek DB + Redis.
- **Remaining deepening (ADR-0013):** analytics alur domain HANYA lewat `AnalyticsUseCase` (snapshot/backfill/sync via ports; enqueue 'daily' satu konvensi jobId `analytics-daily-{id}-{dateKey}`) — jangan tulis backfill/snapshot inline di worker/service. Skip-slot write lewat `AiAutomationSkipRepository.create`; media delete via `deleteMedia()` shared; export batch (tanpa N+1). Draft assembly web SATU builder (`buildDraftPayload`). `media-status` worker dihapus — jangan pakai kembali.
- **Threads limits & publisher compliance (ADR-0012):** batas post (500/5 seg/poll/topic tag) HANYA dari `THREADS_LIMITS` di BE & FE — jangan hardcode di komponen. Publisher: publishing-limit HANYA lewat `PublishLimitPort`; teks CTA-reply lewat `CtaReplyUseCase` (disclosure hashtag per tipe); error/token taxonomy HANYA di `workers/threads-api-error.ts` (dipakai publisher & analytics — jangan tulis ulang subcode/aturan token inline).
- **Worker bootstrap & posts validation (ADR-0011):** bootstrap worker HANYA via `AutomationOrchestrator.bootstrap()` (QueuePort) — worker tidak memegang prisma/enqueue sendiri. Validasi draft post HANYA lewat `validatePostDraft` (pakai `THREADS_LIMITS`, jangan hardcode); create & update parity (mediaUrls sinkron, re-enqueue publish saat SCHEDULED, `addToPublishQueue` upsert scheduledPost + guard masa depan).
- **Metrics & trending satu sumber (ADR-0010):** Engagement Rate HANYA lewat `analytics/metrics.ts` — `postEngagementRate` (eng/views fraksi, learning), `postEngagementRatePercent` (views-persen, snapshot post), `accountEngagementRate` (impressions-persen, dashboard), `followersDelta`. JANGAN tulis ulang formula inline di worker/service/use case. Trending HANYA lewat `RefreshTrendingUseCase` (port `TrendingSearchPort` di `ports/`) — `TrendingService.refreshTrending` dihapus.
- **Threads TIDAK punya sistem hashtag — JANGAN pernah sisipkan `#` di teks CTA/reply:** menulis `#affiliate`/`#sponsor` di Threads otomatis menyambung ke **topic/community** yang terlihat di post. CTA auto-reply (prompt + fallback `Baca selengkapnya di sini: <url>`) TIDAK menyisipkan hashtag apa pun. `CtaLinkType` ('affiliate'/'sponsor'/'own'/'bio') HANYA metadata — tidak memengaruhi output reply. Jangan reintroduce "hashtag disclosure" (asumsi Instagram/Facebook yang salah).
- **Arsitektur LLM module (ADR-0008) — pindah lewat ports/usecases/orchestrator, JANGAN ke service lama:** `modules/llm` sudah refactor DDD: `ports/` (abstract-class token DI), `adapters/` (Prisma/BullMQ/Threads), `usecases/` (murni, mock-testable), `orchestrator/` (koordinasi saja). `LlmService` & `AutomationService` TIDAK ADA (dihapus) — controller & worker memakai orchestrator/use case. Tambah fitur baru: port → adapter → use case → orchestrator. PersonaService = facade CRUD persona (tetap).
- **Anti-duplikasi gambar auto-post (use-once lock):** `pickPersonaImage` memilih gambar folder persona yang **belum** menempel di post `SCHEDULED/PUBLISHING/PUBLISHED` (`PostMedia` join) — gambar dipakai sekali lalu tidak lagi (unlock otomatis saat post DRAFT/FAILED). Stok habis → slot text-only permanen (jangan recycle, jangan balik ke in-memory rotation). Stok = `GET /llm/persona/:id/image-stock` `{total, locked, available}`.
- **Trend format (trendNote):** terpisah dari `learningNotes`; `AiPersona.trendNote` + `trendNoteExpiresAt` (TTL 3/7/14 hari, default 7); di-inject ke prompt hanya saat belum expired (`trendNoteExpiresAt > now`); Hapus = PATCH `trendNote: null`. `GET /llm/analyze-trend` ekstrak mekanika format (JSON `{name, mechanics, examples}`) — bukan STRENGTHS/RECOMMENDATIONS.
- **Calendar media shape:** endpoint `/schedule` WAJIB mengembalikan `post.media` flat (`pm.media`), bukan nested `media[0].media` — FE `calendar-view` membaca `media[0].url`. Jangan regress ke shape nested.
- OAuth tokens: encrypt with `EncryptionService` before DB write; persist **refreshToken** when Meta returns it.

### Secrets & git (agent execution)
- Secrets: never commit `.env`, `*.pem`, `*.key`, or real API keys. Use `.env.example` placeholders only. Jangan print secret ke log/chat.
- **Jangan `git commit` / `git push` / amend / force-push** kecuali user minta eksplisit di turn itu.
- Jangan `git reset --hard`, jangan hapus data user tanpa minta.
- Prefer small, focused commits **hanya setelah** user setuju; conventional prefixes: `feat:`, `fix:`, `chore:`, `docs:`.

### Quality gate (phase / checklist)
- Selesaikan item checklist **berurutan** (P0 → P1 → …) kecuali Catatan bilang paralel aman.
- Tiap item/phase: jalankan field **Test** di `active.md`; harus **PASS (exit 0)** sebelum lanjut phase berikutnya.
- Setelah ubah worker / AuthModule queue wiring: `pnpm --filter @threadsage/api build` + **restart** `start:worker` (worker = `node dist/workers/main` **tanpa** watch; jangan asumsikan hot-reload).
- Setiap module yang inject queue `analytics-fetch` (mis. `AuthService`/`AnalyticsService`/worker) WAJIB `BullModule.registerQueue({ name: 'analytics-fetch' })` di module tsb — `AuthModule` sudah register; jangan hapus tanpa verifikasi worker boot.
- Baca `docs/AGENT-CHANGELOG.md` sebelum sentuh auth/OAuth, Threads client, middleware, analytics, workers — jangan regress.

### Bahasa
- Output agent ke user: **bahasa Indonesia** (lihat header file ini).

## Location tagging (DISABLED)

Fitur location tagging (search + tag lokasi di post Threads) dalam keadaan **disabled** karena:

- **Status:** Membutuhkan OAuth scope `threads_location_tagging`
- **Syarat:** Meta **Advanced Access / App Review** — tanpa itu, query selain "Menlo Park" mendapat `OAuthException code 10` / `subcode 4279067`
- **FE:** Tombol "Add location" disembunyikan, diganti info singkat bahwa fitur disabled
- **BE:** Endpoint `GET /threads/location-search` return `{ data: [], disabled: true, reason: 'location_tagging_disabled' }` tanpa memanggil Meta API, menghindari spam error

### Re-enable

1. App disetujui di Meta App Console (Advanced Access untuk `threads_location_tagging`)
2. Set env `THREADS_SCOPES` termasuk `threads_location_tagging`
3. User reconnect akun (Settings → Connect) — `Account.scope` otomatis di-update
4. Balikkan perubahan:
   - `threads.controller.ts` — kembalikan implementasi `searchLocation()` ke semula
   - `composer.tsx` — kembalikan UI location picker (blok yang dihapus ada di riwayat git)
   - Hapus section ini dari `AGENTS.md`

> **Best practice:** reconnect = timpa (upsert), bukan tolak. Update akun yang ada, jangan buat row baru.

## @mention (manual, tanpa typeahead)

Tombol `@` di composer hanya menyisipkan karakter `"@"` — user mengetik username penuh sendiri.

- **Status:** mention tidak punya autocomplete/typeahead (sengaja, keep-as-is)
- **Alasan:** implementasi suggestion butuh OAuth scope `threads_profile_discovery` + Meta **App Review** — belum jadi prioritas
- **FE:** `handleToolbarAction("mention")` di `composer.tsx` menyisip `"@"` pada segment aktif, tidak ada `profile_lookup`
- Jangan tambahkan `profile_lookup` di BE tanpa menyetel scope tersebut di `THREADS_SCOPES` + reconnect akun

### Re-enable

1. App disetujui di Meta App Console (Advanced Access untuk `threads_profile_discovery`)
2. Set env `THREADS_SCOPES` termasuk `threads_profile_discovery`
3. User reconnect akun (Settings → Connect)
4. Implementasikan typeahead + `profile_lookup` di BE, lalu hapus section ini dari `AGENTS.md`

## AI Generate automation (persona + auto-post + self-tune)

Fitur di **in-process BE NestJS** (`apps/api`) — **jangan** spawn microservice terpisah.

- **Lokasi:** `apps/api/src/modules/llm/*` (persona, automation, reference-analysis, audience-timing) + `apps/api/src/workers/ai-automation.worker.ts` (queue `ai-automation`). FE: tab AI Generate `/content` → Persona (primary) + Quick generate (secondary).
- **Queue `ai-automation`:** WAJIB ter-register di module yang inject queue (`LlmModule` sudah register `ai-automation` **dan** `post-publish`; `QueueModule` global + `WorkerModule` juga). Worker path tidak import `QueueModule` — hapus register di `LlmModule` → `UnknownDependenciesException` saat `start:worker` (lihat AGENT-CHANGELOG). Setelah ubah worker: `pnpm --filter @threadsage/api build` + **restart** `start:worker`.
- **Text-only MVP:** post hasil automation selalu `mediaUrls: []` (tanpa media). Cap **500** char (`THREADS_LIMITS.MAX_TEXT_LENGTH`). Jangan tambah jalur image/video gen di MVP.
- **Pre-gen 3 hari (queue-based, bukan lazy) + refill harian self-scheduling:** saat enable + daily bootstrap → job **`refill`** (jobId `ai-refill-${accountId}-${YYYYMMDD}`, delay 0, idempoten) yang generate post AI untuk **semua slot kosong horizon 3 hari** (`slotsInHorizon` di `audience-timing.ts`; **tanpa cap** — hapus `MAX_REFILL_POSTS`) sebagai `Post SCHEDULED` + `ScheduledPost` + job `post-publish` — sehingga langsung tampil di Calendar. **Di akhir refill**, worker self-schedule refill besok: `ai-refill-${accountId}-${YYYYMMDD-besok}` dengan `delay = msUntilNextMidnight(tz)` (helper di `audience-timing.ts`) → horizon tetap penuh tiap hari **tanpa cron** (jangan tambah @nestjs/schedule). `run-slot` (jobId `ai-auto-{accountId}-{dateKey}-{index}`, delay sampai `runAt`) di-enqueue per slot kosong saat refill — **safety net**: skip jika slot sudah punya post; pastikan tetap di-enqueue dari `refill()` (jangan hapus).
- **Post.automationId:** semua post hasil automation di-set `automationId` → badge **"Auto"** di Calendar + dasar bulk-cancel. Post AI di Calendar bisa **di-edit teksnya** (`PATCH /posts/:id`, max 500) dan **di-cancel per post** (→ Draft).
- **Disable automation (tombol Cancel / Switch OFF → dialog konfirmasi):** hapus job `ai-auto-`/`ai-refill-`/`ai-learning-` pending + **bulk-cancel** post AI pending (hapus publish job + `ScheduledPost`, post → `DRAFT`). FE menampilkan toast sukses/gagal + polling singkat konfirmasi post masuk Calendar.
- **jobId stabil (anti double-job):** refill → `ai-refill-${accountId}-${YYYYMMDD}`; learning → `ai-learning-${accountId}-${YYYYMMDD}`; slot → `ai-auto-${accountId}-${date}-${index}`. Redis dedupe by jobId.
- **Rate Meta:** `generateAndSchedulePost` (dipakai refill & run-slot) cek `threads_publishing_limit` (max 250 post/hari/profile) sebelum enqueue publish; UI soft-cap 1–5 post/hari, hard ≤10 (`postsPerDay`).
- **Checker draft LLM (fail-closed):** `apps/api/src/modules/llm/draft.ts` (`normalizeDraft`/`validateDraft`) dipakai worker + llm.service — tolak: prompt-echo (≥2 penanda fragmen instruksi, mis. "we need to generate"/"marketing goals"/"pick max"), <10 kata, >500 char, artefak JSON/markdown, **kemiripan berlebih vs post sukses terakhir** (>0.75 token overlap). Retry ≤2× (temp 0.5 + instruksi dipertegas); gagal total → **skip slot** (`skipped_invalid_*`, JANGAN publish garbage). `maxTokens` 600 (worker) / 700 (llm.service), temp awal 0.6. Manual path: draft cacat tidak disimpan (pesan "generasi gagal").
- **Anti double-post:** worker `ai-automation` memakai mutex per-akun (`withAccountLock`, in-process `Map<accountId, Promise>`) utk `refill` + `run-slot` — job kedua utk akun sama menunggu, lalu re-check `existing` (ScheduledPost) → tidak generate dobel. Multi-instance worker (mis. 2 worker jalan) perlu Redis lock — dev cukup mutex in-process. Jangan hapus lock ini tanpa menggantinya dgn mekanisme serialisasi lain.
- **Session cookie tunnel (authjs non-secure):** `@auth/core` menghitung `useSecureCookies` dari **URL request** (`url.protocol === "https:"`), bukan env — tunnel yang meng-terminate TLS → server lihat `http:` → cookie = `authjs.session-token` (tanpa `__Secure-`). Middleware harus coba SEMUA nama cookie sesi yang hadir dan pakai yang pertama **lolos verifikasi** (jangan hardcode `__Secure-`; cookie `__Secure-` basi bisa invalid & menghalangi yang valid). Debug log `[middleware]` aktif non-prod.
- **Self-tune:** `learning-daily` baca `PostAnalytics` **window 7d** (bukan full history import) → LLM analisis **baseline-relative** (views & engagement rate vs avg 7d, label `ABOVE/AT/BELOW`, jam publish) → diagnosis JSON `{per_post[], patterns[], actions[]}` (fallback plain text) → `AiLearningRun` + append `AiPersona.learningNotes` (cap 2000) yang di-inject ke **system prompt** `generateFromPersona`. Jangan reintroduce full 90d post import di learning. **Harian self-scheduling:** di awal `runLearning()` → `scheduleNextLearning()` enqueue `ai-learning-${accountId}-${YYYYMMDD-besok}` dengan `delay = msUntilNextMidnight(tz)` (helper `audience-timing.ts`) — berjalan tiap hari **tanpa cron/restart**, tetap ter-chain walau `skip: no_posts`. TIDAK dipicu per-generate/refill (harian cukup; hemat token).
- **Humanize (pass kedua):** `POST /llm/humanize` — tulis ulang draft agar alami/manusiawi (variasi kalimat, kontraksi, larang frasa AI-klise). Guardrail: **jangan tambah fakta/URL/link/hashtag baru**, bahasa ikuti input, **≤500** (400 bila >500; hard-slice `slice(0,500)`); temperature 0.9; log `source: ai-humanize`. FE: tombol **Humanize** + **Copy** per draft (AI Generate Persona & Quick) — hasil menimpa teks draft + badge "Humanized"; tombol selalu terlihat (bukan hover-only).
- **Geo / audience:** Threads tidak expose country targeting organik seperti Ads. Jam optimal = heuristic (`audience-timing.ts`, ID/US) + UI info box disclaimer "best-effort komunitas, bukan jaminan Meta". Jangan tampilkan claim "guarantee US reach".
- **Analytics & Recent Posts self-schedule:** `analytics.worker` — di awal `fetchDailyAnalytics()` → `scheduleNextAnalytics()` enqueue `analytics-daily-${accountId}-${YYYYMMDD-besok}` (`delay = msUntilNextMidnight('Asia/Jakarta')`) → `PostAnalytics` + widget Recent Posts ter-refresh tiap hari **tanpa restart** (sebelumnya hanya saat bootstrap worker). Jangan hapus; cancel automation tidak menyentuh job analytics.
- **Trending / topik hot (web-search context):** `GET /llm/trending?personaId=` (cache 24 jam + fresh/stale + auto-enqueue bila basi) & `POST /llm/trending/refresh` (force). Provider `trending.provider.ts`: **Tavily** (topic `news`, `time_range: day`, `include_domains` sumber lokal ID) → fallback **Serper** (`google.serper.dev/news`, `gl/hl=id`, `tbs=qdr:d`) saat error/timeout/rate-limit. Key opsional: `TAVILY_API_KEY`/`SERPER_API_KEY` (keduanya kosong → fitur mati graceful, generate tetap jalan — jangan throw di save/generate). **Lokasi env + restart:** bare node/pnpm membaca `apps/api/.env` (**symlink ke root `.env`** di repo ini) — docker compose membaca `.env` ROOT (`env_file: ../.env`). Env dibaca **saat boot**: setelah ubah key WAJIB restart API + worker (`node dist/main.js`, `node dist/workers/main.js`), bukan hot-reload — status terlihat di boot log API "Trending: configured (tavily…)" & response `provider` (`tavily|serper|none`). Job `trending` di queue `ai-automation` (jobId `trending-${personaId}-${YYYYMMDD}` anti-dobel) di-enqueue saat save/update persona + bootstrap daily semua persona `isActive`. Cache di-inject ke system prompt `generateFromPersona` sebagai "Topik & momentum terkini" **hanya jika fresh ≤24 jam** (guardrail: maksimal 1–2 topik natural, jangan paksakan, jangan klaim fakta). FE: chip status di section Persona (polling 4 detik) jadi **tombol toggle → inline expandable list** berisi judul item + sumber + tanggal + link buka tab baru (`max-h` + scroll) — **bukan hover-only** (NN/g: konten esensial tampil di layar; hover tak jalan di touch). Threads **tidak punya trending API** — tren harus dari sumber eksternal ini.
- **Domain Threads:** kanonik Meta = **`threads.com`** (`threads.net` redirect 302). Semua parsing host-agnostik via `threads-url.ts` (`parseThreadsUsername`/`parseThreadsPostId`, regex `threads\.(?:net|com)` + www + @) — dipakai reference-analysis & threads-profile; placeholder FE pakai threads.com. Jangan kembali ke regex `threads.net` saja.
- **Reference profile URL:** URL `threads.com/@username` (bukan permalink) → konten = bio + 3 post terakhir. Akun terhubung (token VALID) diprioritaskan via API `listPosts` (tanpa biaya); publik via `ThreadsProfileService.scrapeProfile` (Apify, reuse fitur profil→persona). Jangan kembalikan ke ekstraksi `og:description`-only (konten tipis → LLM "no reference material"). Parser section `reference-sections.ts` (toleran `### STRENGTHS`, `- S:`, `1. R:`, prefix dobel; filter hasil <3 char) — jangan dipersempit ke format tunggal.
- **Reference URL fetch:** `maxContentLength` 2MB (bukan 50KB — halaman threads.com ~750KB); ekstraksi bertingkat og:description → stripHtml; permalink milik sendiri: token EXPIRED → error "reconnect akun atau paste teks" (bukan "link tidak bisa diambil"); publik login-wall → error "paste teks". Fallback Apify utk 1 post publik **tidak dipakai** — actor `threads-scraper` menolak fetch kecil (`margin_guard`); pakai jalur profil (bio+3 post) bila perlu.
- **Profil → persona (bio):** actor Apify `threads-scraper` mengembalikan field **`bio`** (bukan `biography`) — dan sering kosong (NASA pun ''). Resolusi bio berlapis: actor `bio` → IG `web_profile_info` (1 attempt; node/axios sering kena 429 rate-limit fingerprint TLS — curl lolos) → og:description halaman publik (flaky: kadang login shell). Bila semua gagal → bio persona kosong + jangan fabricated. LLM analysis TIDAK butuh bio (niche/voice dari post) — jika gagal JSON, retry 1× (temp 0.3) lalu fallback berpenanda `⚠️` di learningNotes + badge FE.
- **Profil Threads (scrape publik via Apify):** `threads-profile.service.ts` — `POST /llm/analyze-threads-profile { url }` → parse username → actor Apify `george.the.developer/threads-scraper` (run+poll ≤120s, **hanya teks**: bio + 3 post teratas, tanpa metrik) → LLM analisis → **buat `AiPersona` baru** (accountId = akun pertama user agar tampil di tab Persona). Opsional: tanpa `APIFY_API_KEY` fitur mati graceful (free tier Apify $5/bln ≈ 29 analisis); **cooldown 60s per username**; profil privat → error; jangan ubah ke scrape metrik tanpa keputusan eksplisit. FE: panel Reference → mode "Profil Threads".
- **Reference analysis:** `POST /llm/analyze-reference` (markdown/csv/url, cap 50.000 chars); permalink Threads hanya di-fetch via API jika post milik akun terhubung; URL publik gagal → 400 minta paste text.

## Known gaps (do not reintroduce; fix if you touch the area)

| Issue                                                                                                                             | Location                                         |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Media publish needs public URL (not localhost MinIO) for Meta — dev `S3_PUBLIC_URL` = `http://localhost:9000/threadsage-media` (gambar tampil di library); **publish ke Meta butuh tunnel publik**: jalankan tunnel (lhr.life / localhost.run / cloudflared) lalu set `S3_PUBLIC_URL` ke URL tunnel + `UPDATE "Media" SET url=replace(url, '<old>','<new>')` untuk backfill | storage / tunnel                                 |
| Threads API `/insights` — param `period` tidak support user insights                                                              | `threads.client.ts`                              |
| Threads API `/insights` — `followers_count` bukan field valid di `/{userId}` endpoint                                             | `threads.client.ts`                              |
| Threads API token response — tidak return `token_type`; butuh `conform`                                                           | `auth.service.ts`                                |
| Threads API OAuth — butuh `client_secret_post` auth method (tidak support Basic Auth)                                             | `auth.service.ts`                                |
| Middleware `getToken()` — butuh `secureCookie` + `cookieName` eksplisit                                                           | `middleware.ts`                                  |
| `GET /media` paginated (`{ data, meta }`) — FE wajib ambil `data.data` (jangan `Array.isArray(response)`); guard fetch dgn `useSession` sebelum token API siap; interceptor 401 redirect `/login` HANYA saat accessToken ter-set (bukan null = race mount) | `media-grid.tsx`, `composer.tsx`, `api-client.ts` |
| **Persona WAJIB di-scope ke akun aktif (`accountId`), jangan hardcode akun pertama user:** `analyze-threads-profile` menerima `accountId` (divalidasi milik user; null → fallback akun pertama utk compat); `AiReferencePanel` kirim `accountId` saat create-persona & apply-tips; list persona selalu di-filter per akun aktif. Bug pernah: persona dibuat dari profil @auzan tersimpan ke akun Irfan | `threads-profile.service.ts`, `ai-reference-panel.tsx`, `ai-persona-form.tsx` |
| **CTA bio ("gas kepoin di bio") — fitur terpisah dari CTA link:** `AiAutomation.bioRate` (0/20/50, default 20) terpisah dari `ctaRate`; prioritas per post: bio menang → `Post.ctaStyle='bio'` + prompt sebut produk & akhiri ajakan bio natural tanpa emoji/URL; else ctaRate → reply; else organic. Link persona `type='bio'` = nama produk/jasa TANPA url (url wajib utk non-bio, validasi `assertCtaLinks`). **Auto-reply tetap jalan utk bio** (jeda 23–43 menit): reply = 1–2 kalimat ajakan "cek link di bio" TANPA URL/hashtag/emoji (fallback: 'Detail lengkapnya udah gue rangkum — cek link di bio kalau penasaran ya.'). Jangan satukan dgn ctaRate | `ai-automation.worker.ts`, `publisher.worker.ts`, `persona.dto.ts`, `ai-persona-form.tsx`, `ai-automation-panel.tsx` |
| **Disclosure CTA pakai HASHTAG per tipe, bukan frasa natural:** `CtaLink.type` = `affiliate` \| `sponsor` \| `own` (link lama tanpa type → affiliate). Reply CTA diakhiri 1 hashtag sesuai tipe (#affiliate / #sponsor) — **own = tanpa hashtag** (bukan endorsement, sesuai FTC). Jangan regress ke frasa "btw ini link afiliasi ya" | `publisher.worker.ts`, `goals.ts`, `ai-persona-form.tsx` |
| **CTA link WAJIB di-throttle (anti-spam Meta):** jangan reply link afiliasi di SETIAP post. `AiAutomation.ctaRate` preset 0/20/50 (% post dgn CTA; default 20); `shouldUseCta` roll probabilistik + **burst guard** (2+ CTA dalam 3 post terakhir → paksa organic); link dipilih **round-robin** per persona (bukan acak). Saat organic: prompt tanpa ctaLine (post murni). Reply CTA WAJIB **disclosure afiliasi** natural (Meta Branded Content). Jangan regress: jangan hapus throttle/burst guard, jangan balik ke randomPickLink tiap post | `ai-automation.worker.ts`, `automation.service.ts`, `publisher.worker.ts`, `ai-automation-panel.tsx` |
| **Persona Image Folder (auto-post dgn gambar):** tiap persona punya folder = `Media.personaId` (nullable; tanpa personaId = library umum); tiap image bisa diisi `title` + `description`. Refill/run-slot memilih 1 image per post (rotasi merata per persona via `pickPersonaImage`) → prompt LLM di-inject `imageContext` (Judul/Deskripsi — konten harus sesuai gambar, bukan deskripsi harfiah) → `Post.mediaUrls` + `PostMedia` terisi → publisher upload container (IMAGE) + poll status + publish (path sudah ada). Publish image butuh URL publik (tunnel) — dev localhost tidak bisa diakses Meta. Jangan regress: jangan pilih image acak global (harus per persona), jangan hapus imageContext dari prompt | `ai-automation.worker.ts`, `templates.ts`, `media-grid.tsx` |
| **Profil akun (username/name/image) WAJIB di-sync harian, jangan andalkan snapshot connect:** analytics daily memanggil `syncAccountProfile` (GET /me → threadsUsername/threadsName/threadsImage, update bila berubah + log). Tanpa sync, dashboard/header menampilkan avatar & nama lama setelah user ganti di app Threads; username stale juga bikin reference-analysis jalur akun-terhubung miss → jatuh ke Apify berbayar | `analytics.worker.ts` |
| **learningNotes persona = recursive summarization (bukan slice buta):** `runLearning` append insight; bila > 2000 char → LLM ringkas (`summarizeLearningNotes`, pola Letta) dengan struktur `## Fakta stabil` + `## Insight terbaru`; anti prompt-echo (ambil dari `lastIndexOf('## Fakta stabil')` + buang trailing meta lines); fallback `clipToCharLimit` (potong batas kata, bukan tengah kalimat). JANGAN regress ke `merged.slice(-2000)` — itu memotong tengah kalimat ("…Also") & membuang insight lama | `ai-automation.worker.ts`, `learning-notes.ts` |
| **Anti double-post (WAJIB baca):** (1) `ScheduledPost` unique `(accountId, scheduledAt)` — 1 slot = 1 post/akun; P2002 ditangkap `generateAndSchedulePost` (hapus post duplikat). (2) `run-slot` skip bila slot sudah ada. (3) mutex per-akun. **Gejala worker stale = double-post walau source benar**: worker memuat kode saat START — setelah ubah worker WAJIB build + RESTART; cek `ps -o lstart` vs mtime `dist/workers/ai-automation.worker.js` | `ai-automation.worker.ts`, `schema.prisma` |
| **Endpoint LLM berat WAJIB async (enqueue + polling):** `POST /llm/analyze-reference` & `/llm/analyze-threads-profile` = enqueue BullMQ `ai-automation` (tipe `reference-analyze` / `persona-analyze`) → balas `{ jobId }` seketika; worker proses scrape Apify + LLM (90–120s+); FE polling `GET /llm/analyze-reference/:jobId` (interval 2.5s, timeout 300s) → `{ status: 'pending' \| 'done' \| 'failed', result?, error? }`. Hasil dari `job.returnvalue`. JANGAN regress ke sync — FE `apiClient` timeout 30s (server lanjut & Apify tetap ditagih walau FE menyerah). Retry parse ketat (maxTokens 900 + `summarizeStrict` saat 0 S/R) sudah built-in | `llm.controller.ts`, `ai-automation.worker.ts`, `api-client.ts` |
| **Fetch-on-mount WAJIB guard session:** `accessToken` di `api-client.ts` di-set async oleh `ThreadsLinkSync` (setelah `useSession` selesai) — dan effect anak (halaman) jalan SEBELUM effect induk. Semua fetch API di mount harus menunggu `useSession().status !== "loading"` (deps `[sessionStatus]`) atau `useActiveAccount().loading`. Sudah di-guard: `/media` (MediaGrid), `/settings` (fetchAccounts), dashboard & `/calendar` (via useActiveAccount), composer (fetch hanya di handler). Jangan regress — gejala: halaman diam-diam kosong ("No accounts connected", grid kosong) karena 401 race | `settings/page.tsx`, `media-grid.tsx`, `use-active-account.tsx` |
| Media grid `/media` harus render preview gambar (`<Image unoptimized>` dari `thumbnailUrl ?? url`); `next.config.ts` remotePatterns S3 dibangun dari `new URL(S3_PUBLIC_URL)` (hostname tanpa port, `port` field terpisah, protocol http/https otomatis) — jangan hardcode `https` + hostname ber-port | `media-grid.tsx`, `next.config.ts` |
| Next.js dev — butuh `allowedDevOrigins` untuk akses via tunnel                                                                    | `next.config.ts`                                 |
| Media publish needs public URL (not localhost MinIO) for Meta                                                                     | storage / tunnel                                 |
| Threads API `/insights` — param `period` tidak support user insights                                                              | `threads.client.ts`                              |
| Threads API `/insights` — `followers_count` bukan field valid di `/{userId}` endpoint                                             | `threads.client.ts`                              |
| Threads API token response — tidak return `token_type`; butuh `conform`                                                           | `auth.service.ts`                                |
| Threads API OAuth — butuh `client_secret_post` auth method (tidak support Basic Auth)                                             | `auth.service.ts`                                |
| Middleware `getToken()` — butuh `secureCookie` + `cookieName` eksplisit                                                           | `middleware.ts`                                  |
| Next.js dev — butuh `allowedDevOrigins` untuk akses via tunnel                                                                    | `next.config.ts`                                 |

> **Media flow (sudah sesuai intended — do not regress):** Semua file lewat `POST /media/upload` → attach post dengan `mediaIds[]` → BE isi `mediaUrls` denormalized + `PostMedia` relasi (`posts.service.ts`). Composer memakai `mediaIds` untuk upload lokal (tombol 🖼️ → `uploadMedia`) DAN reuse aset via dialog picker library (ikon 🔍 → `fetchMedia` → `selectedLibraryAssets`); halaman `/media` = pengelola aset (upload massal/lihat/hapus), satu store yang sama — sesuai best practice "upload sekali, reuse via ID" (Threads API: attach by `media_id`, bukan URL). **Jangan** menambah jalur `mediaUrls` baru di BE dan jangan kembalikan composer ke `mediaUrls`.

## Implemented fixes (anti-regression)

Full list: `docs/AGENT-CHANGELOG.md`. When touching auth/OAuth, Threads client, middleware, analytics, or workers — read that file first and do not regress.

- **Multi-app Meta OAuth rotation (ADR-0016):** `AppRegistryPort` (getClientId/getClientSecret/nextApp/getAppAt/skipNext/peekStats) + adapter Redis (INCR atomic) & InMemory (`APP_REGISTRY_BACKEND=memory`); env `THREADS_CLIENT_IDS/THREADS_CLIENT_SECRETS` comma-separated (mismatch → boot gagal); authorize → nextApp → state `appIndex` → callback exchange dgn app SAMA (`getAppAt`); ownership `Account.connectedAppId`/`connectionOrder`; quota tester penuh → `skipNext()` + retry sekali; `/health.appRegistry` = mode/apps/currentIndex/redisBacked. Setup: `docs/MULTI-APP-SETUP.md`. JANGAN baca `THREADS_CLIENT_ID/SECRET` langsung di auth — wajib lewat port.
- **90d backfill + period engagement totals:** Backfill 90 hari sekali di OAuth connect (bukan tiap page). Engagement cards (likes/replies/reposts/quotes) = Meta period totals via live API call, bukan SUM snapshot harian.
- **Recent Posts = top 5 Meta sync on connect+daily (~6 call):** Recent Posts widget diisi 5 post terbaru dari Meta via `listPosts(limit=5)` + per-post lifetime insights di OAuth connect dan daily cron. **Bukan** 90d post import. 90d backfill = account `AnalyticsSnapshot` saja. Jangan reintroduce full-history post import di connect.
- **PostAnalytics upsert + sweep (jangan regress metric-0):** `PostAnalytics` punya `@@unique([accountId, postId])` — fetch per-post **wajib upsert** (bukan create), error **rethrow** (jangan telan → job 'completed' palsu). Publisher enqueue re-fetch tertunda 30 menit (`post-metrics-{postId}-30m`); daily/backfill jalankan `sweepPostMetrics` (14 hari, cap 20) setelah `syncRecentPosts`. Lihat AGENT-CHANGELOG.
- **Skip-slot (cancel per-post permanen):** `AiAutomationSkip` (`@@unique([automationId, slotTime])`) — `ScheduleService.cancel` tulis skip saat post punya `automationId`; `refill`/`run-slot` **wajib** memfilter slot yang di-skip (jangan hapus) + prune > 7 hari. "Cancel automation" (disable) tetap jadi penghenti total. Lihat AGENT-CHANGELOG.
- **Goals + CTA Links (link-in-reply):** persona punya `goals` (enum `goals.ts`, jangan tambah key baru tanpa update DTO `IsIn` + FE chips) + `links` `{title,url}`. Link **dilarang di post utama** — `generateAndSchedulePost` pick 1 link acak → `Post.ctaLink`; setelah publish, job `cta-reply` (delay random 23–43 mnt) reply 1 kalimat CTA via `reply_to_id`. Jangan regress guard `ctaLink` / dedupe `cta-reply-{postId}`. Lihat AGENT-CHANGELOG.

## Git

- **PUSH HANYA OLEH USER** — agent (Reasonix / OpenCode / dll) **JANGAN pernah `git push` / `git push -u`**; user selalu push sendiri ke GitHub. Kalau push perlu dilakukan, sampaikan perintah ke user.
- Commit only when the user asks (lihat Hard rules — Secrets & git).
- Do not force-push or amend published history unless requested.
- Prefer small, focused commits. Conventional prefixes: `feat:`, `fix:`, `chore:`, `docs:`.
- OpenCode `/work` boleh commit otomatis **hanya** jika command `/work` bilang demikian **dan** test PASS; Reasonix / agent eksternal: **default no commit**.

## After changes

1. Lint/build the package you touched (`--filter @threadsage/api` or `@threadsage/web`).
2. Prisma schema changes → migrate + `prisma generate`.
3. Keep FE↔BE request/response field names aligned when changing API contracts.
4. If changing agent process/commands, update this file only (`REASONIX.md` / `ANTIGRAVITY.md` symlink otomatis ikut).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:

- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

## OpenCode tooling

Config lives in root `opencode.json`; extensions under `.opencode/`.

| Layer              | What                                                                               | How                                  |
| ------------------ | ---------------------------------------------------------------------------------- | ------------------------------------ |
| Slash commands     | `/capture-plan` `/work` `/status` `/test` `/lint` `/review` `/oauth-check` `/ship` | Type `/<name>` in TUI                |
| Specialist agents  | `@api-reviewer` `@web-reviewer` `@security`                                        | `@<name>` mentions                   |
| Skills (auto-load) | threads-limits, prisma-threadsage, threads-oauth                                   | Description-matching triggers        |
| Plugins            | graphify.js (knowledge-graph bash reminder)                                        | Auto-discovered                      |
| MCP                | Context7 (library docs)                                                            | Remote, needs `CONTEXT7_API_KEY` env |

## Plan→Work workflow

Standard loop setelah plan mode selesai:

1. **`/capture-plan`** — rangkum diskusi → checklist **atomik** di `.opencode/memory-bank/active.md` (tiap item: Path + Aksi + Verifikasi + Test) → commit memory-bank. Jangan eksekusi app code.
2. **Eksekusi (pilih satu harness):**
   - **OpenCode `/work`** — 1 item; **`/work p1`** (atau `p0`/`p2`/…) batch phase; **`/work verifikasi`** section Verifikasi.
   - **Reasonix (opsional, DeepSeek long session):** satu prompt mis. _baca `active.md` + `AGENTS.md` (atau `REASONIX.md` symlink); kerjakan unchecked P0→Pn berurutan; tiap phase field Test harus PASS; centang `[x]`; **jangan commit**_. Cocok untuk grind mechanical + cache-friendly.
3. **`/status`** — progress dari memory-bank (read-only).
4. **Commit** — user / OpenCode `/work` sesuai policy; Reasonix default tidak commit.

Alur tipikal OpenCode: `/capture-plan` → `/work p0` → `/work p1` → … → `/work verifikasi`.  
Alur hybrid: `/capture-plan` → Reasonix `P0–Pn` → human `git diff` → OpenCode review/commit.

Detail: `.opencode/commands/capture-plan.md`, `.opencode/commands/work.md`. Entry agent: `AGENTS.md` (= `REASONIX.md` / `ANTIGRAVITY.md` via symlink).
