# ADR-0014: Residuals Completion — Analytics Post Path, Posts Cleanup, Persona Port, Trending/Web Single-Source

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-10 |
| **Authors** | Semar (Architect), Irfan (User), Reasonix (grilling session) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0008…0013 |

---

## Context & Problem Statement

Architecture review #6 (2026-08-10) — residuals setelah ADR-0008…0013:

1. **Analytics worker masih memegang dead copy** (fetchDailyAnalytics, scheduleNextAnalytics, syncRecentPosts,
   sweepPostMetrics, markTokenExpired — tanpa caller setelah ADR-0013) dan jalur `'post'` (`fetchPostAnalytics`)
   masih inline raw-prisma, 0 spec.
2. **Posts**: `createThread` orphaned (tanpa caller, skip validatePostDraft & ownership); `schedule()`
   meng-implementasi ulang `addToPublishQueue` (delay/upsert/jobId) — dua jalur enqueue.
3. **PersonaService** — outlier terakhir: 240 baris raw prisma ×10, bypass `AiPersonaRepository` (port dipakai
   use cases lain); controller CRUD → service langsung.
4. **Trending dual-path**: `getForUser`/`enqueueRefresh` masih service (use case aktif di v2); composer
   `buildDraftPayload` belum single-source (branch publish multi-thread rebuild inline).
5. **Publisher/client**: token-refresh retry-success untested; `threads.client` 393 baris 0 spec;
   `ThreadsService` orphan; 3 method @deprecated.

## Decision

1. **Analytics**: hapus 5 method dead; pindahkan `fetchPostAnalytics` → `AnalyticsUseCase.runPost` + spec.
2. **Posts**: hapus `createThread` (deletion test ✓); `schedule()` panggil `addToPublishQueue` helper.
3. **Persona**: migrasi penuh PersonaService → port/usecase (create/update/remove + deactivateSiblings +
   image-stock); controller → orchestrator; 0 raw prisma di service (service jadi facade tipis / dihapus).
4. **Trending & web**: `getForUser`/`enqueueRefresh` pindah ke use case/orchestrator (hapus TrendingService);
   composer semua branch pakai `buildDraftPayload`.
5. **Publisher/client**: test retry-success; spec dasar threads.client (param mapping + epoch conversion);
   hapus `ThreadsService` orphan + 3 method @deprecated.

## Consequences

- Tidak ada dead code dari migrasi; jalur analytics 'post' teruji.
- Satu jalur enqueue publish; buang orphan ber-bug.
- Persona masuk struktur port (menutup outlier ADR-0008); trending satu jalur; draft assembly single-source.
- Retry token & client teruji; dead deps dihapus.

## References

- Architecture review #6 (`/tmp/architecture-review-1786346285.html`)
- CONTEXT.md — **Analytics Snapshot**, **Post Draft validation**, **Draft assembly (web)**
- ADR-0008…0013

---

*Decision accepted by: Semar (Architect), Irfan (User) — grilling session 2026-08-10.*
