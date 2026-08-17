## Diskusi: Multi-App Meta OAuth Rotation
**Tanggal:** 2026-08-11
**Tujuan:** Implementasi round-robin rotation untuk multiple Meta Developer Apps guna bypass limit 25 akun tester per app (target: 5 apps → 125 accounts capacity).
**Catatan:**
- Strategy: Pure Round-Robin Rotation (no fallback/load balancing) - simple, predictable
- Backward compatible: single CLIENT_ID masih works (existing deployment tidak break)
- State management: Redis persistence untuk rotation index (key: `threadsage:app:rotation_index`)
- Target capacity: 5 apps × 25 accounts = 125 total accounts dalam dev mode
- Competitive dengan SaaS serupa (SocialPilot Pro: unlimited accounts @ $100/month)
- Environment var format baru: comma-separated arrays (`THREADS_CLIENT_IDS`, `THREADS_CLIENT_SECRETS`)
- Database tracking:新增字段 `connectedAppId` dan `connectionOrder` di Account model
- No breaking changes: semua field optional dengan graceful fallback ke single app

## Task: P0 — AppRegistryService Foundation
- [ ] **Buat AppRegistryService dengan Redis persistence**
  - Path: `apps/api/src/modules/auth/app-registry.service.ts`
  - Aksi: Buat service baru untuk manage multiple Threads apps dengan round-robin logic
  - Verifikasi: Service loads from env, initializes Redis connection, logs "Multi-app mode enabled: X apps"
  - Test: `pnpm --filter @threadsage/api lint`
  
- [ ] **Register AppRegistryModule di AuthModule**
  - Path: `apps/api/src/modules/auth/auth.module.ts`
  - Aksi: Add `AppRegistryModule` to imports, inject `AppRegistryService` ke `AuthService` constructor
  - Verifikasi: Module compiles, no dependency injection errors on startup
  - Test: `pnpm --filter @threadsage/api build`

## Task: P1 — Database Schema Migration
- [ ] **Update Prisma schema dengan new fields**
  - Path: `apps/api/prisma/schema.prisma`
  - Aksi: Tambah `connectedAppId String?` dan `connectionOrder Int @default(0)` ke model `Account`
  - Verifikasi: Schema valid, @@unique constraint tetap `(userId, threadsUserId)`, comments added
  - Test: `pnpm --filter @threadsage/api exec prisma validate`
  
- [ ] **Create and run migration**
  - Path: `apps/api/prisma/migrations/YYYYMMDDHHMMSS_add_account_app_fields/migration.sql`
  - Aksi: Generate migration via Prisma CLI, execute migration
  - Verifikasi: Migration applies without errors, columns exist in DB
  - Test: `pnpm --filter @threadsage/api prisma:migrate`

- [ ] **Regenerate Prisma client**
  - Path: `apps/api/node_modules/.prisma/client`
  - Aksi: Run `prisma generate` after schema change
  - Verifikasi: Client regenerated with new types for `connectedAppId` and `connectionOrder`
  - Test: `pnpm --filter @threadsage/api exec prisma generate`

## Task: P2 — AuthService Integration
- [ ] **Modify AuthService.authorize() method**
  - Path: `apps/api/src/modules/auth/auth.service.ts`
  - Aksi: Inject `AppRegistryService`, call `getClientId()` dan `getClientSecret()` instead of direct env access
  - Verifikasi: Log shows "OAuth URL generated: app#X, clientId=..." pada startup
  - Test: `pnpm --filter @threadsage/api lint`

- [ ] **Modify upsertAccountFromTokens() to store app metadata**
  - Path: `apps/api/src/modules/auth/auth.service.ts`
  - Aksi: Store `connectedAppId` and calculate `connectionOrder` saat upsert account
  - Verifikasi: DB row has `connectedAppId` populated, `connectionOrder` increments per user
  - Test: `true` (manual verification via SQL query)

## Task: P3 — Environment Configuration
- [ ] **Update .env.example documentation**
  - Path: `.env.example`
  - Aksi: Add multi-app format examples, document comma-separated syntax, keep single-app as fallback
  - Verifikasi: Comments explain both modes, example shows 5 apps format
  - Test: `true` (visual review)

- [ ] **Document setup guide**
  - Path: `docs/MULTI-APP-SETUP.md`
  - Aksi: Create step-by-step guide for creating 5 Meta Developer Apps, configuring them
  - Verifikasi: Guide includes screenshots/steps for FB Dev Portal, env var setup
  - Test: `true` (manual verification)

## Task: P4 — Testing & Validation
- [ ] **Test backward compatibility (single app mode)**
  - Path: `apps/api/src/modules/auth/app-registry.service.ts`
  - Aksi: Comment out multi-app vars, run server, verify single clientId used
  - Verifikasi: Server starts successfully, logs "Single Threads app configured"
  - Test: `true` (manual test via browser OAuth flow)

- [ ] **Test round-robin rotation**
  - Path: `apps/api/src/modules/auth/app-registry.service.ts`, `Redis`
  - Aksi: Enable 5 apps, call `/auth/threads` endpoint 5 times sequentially
  - Verifikasi: Response `url` parameter `client_id` rotates 1→2→3→4→5→1...
  - Test: `true` (manual test via curl or browser console)

- [ ] **Verify Redis persistence**
  - Path: Redis key `threadsage:app:rotation_index`
  - Aksi: Check Redis counter incrementing with each request, survives restart
  - Verifikasi: `GET threadsage:app:rotation_index` returns incrementing value
  - Test: `docker exec -it <redis-container> redis-cli GET threadsage:app:rotation_index`

- [ ] **Verify database tracking**
  - Path: DB table `"Account"`
  - Aksi: Connect test accounts, check `connectedAppId` distribution across apps
  - Verifikasi: SQL query shows balanced distribution, `connectionOrder` tracks per user
  - Test: `psql postgresql://threadsage:changeme@localhost:5433/threadsage -c "SELECT connectedAppId, COUNT(*) FROM \"Account\" GROUP BY connectedAppId;"`

## Task: P5 — Error Handling & Edge Cases
- [ ] **Implement quota-exhaustion fallback**
  - Path: `apps/api/src/modules/auth/auth.service.ts`
  - Aksi: Catch Meta API error when app hits 25-account limit, rotate to next app manually
  - Verifikasi: Error log + manual index increment + retry succeeds on next app
  - Test: `true` (simulate by adding 25 dummy accounts, attempt 26th connection)

- [ ] **Implement Redis-fallback mode**
  - Path: `apps/api/src/modules/auth/app-registry.service.ts`
  - Aksi: If Redis unavailable, use memory-based rotation with warning log
  - Verifikasi: Log "Redis unavailable, using memory-only rotation", server still starts
  - Test: Stop Redis container, verify server continues with degraded mode

## Task: P6 — Monitoring & Debugging Tools
- [ ] **Add getStats() utility method**
  - Path: `apps/api/src/modules/auth/app-registry.service.ts`
  - Aksi: Expose current rotation state, total apps, current clientId via public method
  - Verifikasi: Method returns `{ totalApps, currentIndex, currentClientId }` object
  - Test: `pnpm --filter @threadsage/api lint`

- [ ] **Add health check endpoint**
  - Path: `apps/api/src/modules/health/health.controller.ts`
  - Aksi: Include app registry status in /health response
  - Verifikasi: Health check endpoint returns `{"appRegistry": {"mode": "multi", "apps": 5}}`
  - Test: `curl http://localhost:4000/api/v1/health && echo "✓"`

## Task: P7 — Documentation & Release
- [ ] **Update AGENTS.md known gaps section**
  - Path: `AGENTS.md`
  - Aksi: Remove "25 accounts limit" gap entry, add note about multi-app config
  - Verifikasi: Gap removed or updated to reflect new capability
  - Test: `true` (visual review)

- [ ] **Create CHANGELOG entry**
  - Path: `docs/CHANGELOG.md`
  - Aksi: Add section documenting multi-app feature, configuration steps
  - Verifikasi: Entry includes version, date, feature description, env var examples
  - Test: `true` (visual review)

## Verifikasi
- [ ] **Path: n/a (repo-wide)**
  - Aksi: Jalankan full test suite + build
  - Verifikasi: Semua perintah exit 0; no compilation errors; no lint failures
  - Test: `pnpm --filter @threadsage/api lint && pnpm --filter @threadsage/api test && pnpm --filter @threadsage/api build`

- [ ] **Path: n/a (end-to-end flow)**
  - Aksi: Complete full OAuth flow dari connect sampai post publish
  - Verifikasi: Can connect >25 accounts total, all functions work normally
  - Test: `true` (manual E2E test via browser)

- [ ] **Path: Docker deployment**
  - Aksi: Deploy to staging/prod environment with 5 apps configured
  - Verifikasi: Production logs show multi-app mode, Redis key persists across pods
  - Test: `docker compose -f docker/docker-compose.yml up -d` + check logs
