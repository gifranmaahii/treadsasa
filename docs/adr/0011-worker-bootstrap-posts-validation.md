# ADR-0011: Worker Bootstrap via QueuePort + Posts Validation Single-Source

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-10 |
| **Authors** | Semar (Architect), Irfan (User), Reasonix (grilling session) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0008, ADR-0009 (Worker Deepening), ADR-0010 |

---

## Context & Problem Statement

Architecture review #3 (2026-08-10):

1. **Worker bootstrap masih menyimpan domain logic** — `ai-automation.worker.onApplicationBootstrap`
   menjalankan raw prisma (`aiAutomation.findMany`, `aiPersona.findMany`) lalu men-enqueue
   refill+learning+trending dgn salinan `enqueueRefill`/`enqueueLearningJob` sendiri (jobId & data identik
   dgn `BullQueueAdapter`). Dua implementasi live dari aturan yang sama → kontradiksi ADR-0009 §3 &
   CONTEXT.md ("worker tidak menyimpan domain logic").
2. **Posts validation duplikat & sudah drift** — `create()` & `update()` menduplikasi 5 aturan verbatim
   (text 500 · poll↔media · GIF↔media/poll · poll count · topic tag); `update()` hardcode `500` (vs
   `THREADS_LIMITS.MAX_TEXT_LENGTH`), tidak sinkron `mediaUrls`, tidak re-enqueue publish saat
   status → SCHEDULED (parity create hilang).

## Decision

### 1. Worker bootstrap → AutomationOrchestrator

- `AutomationOrchestrator.bootstrap()`: `AiAutomationRepository.findEnabled()` (port baru) +
  `AiPersonaRepository.findActiveAll()` (port baru); enqueue refill & learning via
  `QueuePort.enqueueRefill/enqueueLearning`; trending via `TrendingService.enqueueRefresh`
  (satu-satunya tempat — bukan duplikat).
- `ai-automation.worker.onApplicationBootstrap` → panggil orchestrator; salinan
  `enqueueRefill`/`enqueueLearningJob` + raw prisma bootstrap + dep `TrendingService` di worker dihapus.
- Worker benar-benar tipis: hanya dispatch queue.

### 2. Posts: validasi single-source + parity create/update

- `validatePostDraft(dto)` shared (pakai `THREADS_LIMITS`, bukan hardcode) — dipakai `create()` & `update()`.
- Parity penuh pada `update()`: sinkron `mediaUrls` dari mediaIds; re-enqueue publish saat
  status → SCHEDULED + scheduledAt (parity create `addToPublishQueue`); PostMedia delete+create tetap.
- Unit test 5 aturan validasi.

## Consequences

- Tidak ada lagi dua implementasi enqueue yang bisa drift; ADR-0009 §3 ditutup penuh.
- Aturan draft post punya satu sumber (THREADS_LIMITS) + test; drift create/update diperbaiki.
- `posts.service` (608) menyusut; `publisher.worker`/`analytics.worker` bootstrap menyusut.

## References

- Architecture review #3 (`/tmp/architecture-review-1786338591.html`) — kandidat #1 & #2
- CONTEXT.md — **Worker**
- ADR-0009 §3, ADR-0010

---

*Decision accepted by: Semar (Architect), Irfan (User) — grilling session 2026-08-10.*
