# ADR-0013: Remaining Deepening — Analytics Use Case, Web Sweep, Publisher/Seam Cleanup

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-10 |
| **Authors** | Semar (Architect), Irfan (User), Reasonix (grilling session) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0008…0012 (pola ports/adapters/usecases, worker tipis, single-source rules) |

---

## Context & Problem Statement

Architecture review #5 (2026-08-10) — sisa friction setelah ADR-0008…0012:

1. **Publisher sisa ADR-0012**: `llmClient` dead dep; `handleCtaReply` recompute `disclosureTag` (duplikat
   CtaReplyUseCase); `doPublishCarousel` masih blok enqueue-analytics inline (helper hanya dipakai doPublish).
2. **Web sweep belum tuntas**: composer hardcode topic tag 50, poll slice 100, maxLength 500 ×2, MIN_POLL 2;
   calendar-view edit dialog 500; draft assembly duplikat `handlePublishNow` ↔ `handleSchedule`.
3. **Analytics — domain untested terbesar**: `getOverview` 233 baris (N+1 snapshot + recent-posts) + worker 610 baris
   inline (backfill/snapshot/sync) — 0 spec jalur live; konvensi enqueue 'daily' di 3 tempat (jobId beda).
4. **Seam-completions**: skip-slot write inline (port tanpa create); media `remove()`/`bulkDelete()` dual-write
   duplikat; export N+1 per post — semua 0 spec.
5. **PersonaService di luar struktur port** (`assertCtaLinks` enforcement jauh dari `CtaLink`); media-status
   worker+queue mati (polling inline di publisher).

## Decision

1. **Publisher cleanup (ADR-0012 tuntas)**: hapus dead `llmClient`; `handleCtaReply` pakai output use case
   (buang recompute); `doPublishCarousel` → `enqueuePostMetrics` helper.
2. **Web sweep penuh**: composer & calendar-view pakai `THREADS_LIMITS` di SEMUA batas (MAX_TOPIC_TAG_LENGTH,
   MIN_POLL_OPTIONS, MAX_TEXT_LENGTH, MAX_THREAD_SEGMENTS); ekstrak `buildDraftPayload()` shared (publish & schedule).
3. **Analytics**: `AnalyticsUseCase` (snapshot harian/backfill/sync via ports) + `getOverview` dipecah (batch query
   hapus N+1 ×2) + SATU konvensi enqueue 'daily' (jobId kanonik) — 0-spec jalur live jadi teruji.
4. **Seam-completions**: `AiAutomationSkipRepository.create` (P2002 dedupe) dipakai `cancel()`; `deleteMedia()`
   shared (remove & bulkDelete); export batch metrics.
5. **Persona & cleanup**: persona CRUD migrasi ke port/usecase, `assertCtaLinks` enforcement dekat `CtaLink`
   (goals); hapus media-status worker + queue.

## Consequences

- ADR-0012 tuntas penuh; batas post satu sumber di seluruh stack (FE + BE).
- Analytics menjadi domain teruji (use case + spec); N+1 & konvensi enqueue terpadu.
- Skip-slot/media/export punya satu seam; persona masuk struktur port.
- Queue/worker mati dihapus.

## References

- Architecture review #5 (`/tmp/architecture-review-1786343311.html`) — kandidat #1–#5
- CONTEXT.md — **Engagement Rate**, **Post Draft validation**, **Threads limits single-source**
- ADR-0008…0012

---

*Decision accepted by: Semar (Architect), Irfan (User) — grilling session 2026-08-10.*
