# ADR-0010: Trending Dedup + Metrics Standardization

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-10 |
| **Authors** | Semar (Architect), Irfan (User), Reasonix (grilling session) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0008 (DDD LLM Module), ADR-0009 (Worker Deepening) |

---

## Context & Problem Statement

Architecture review #2 (2026-08-10) menemukan dua friction setelah ADR-0008/0009:

1. **Trending refresh duplikat LIVE** — `TrendingService.refreshTrending` (line-for-line identik dgn
   `RefreshTrendingUseCase`); worker 'trending' memanggil service, controller v2 memanggil use case —
   keduanya aktif. Kontradiksi ADR-0008 §3 ("worker memanggil orchestrator/use case"). Bonus:
   `TrendingSearchPort` dideklarasikan di dalam file use case dan adapter meng-import *dari* use case
   (dependency adapter→usecase terbalik).
2. **Engagement Rate tiga lokasi, dua formula** — analytics (worker 4× + service 1×, berbasis
   `impressions`) vs learning loop (`engagement / views`, sesuai CONTEXT.md). Dua angka berbeda utk
   konsep yang tampak sama; formula di-inline (tidak teruji).

## Decision

### 1. Trending: satu jalur, port di tempatnya

- Worker `process('trending')` → `RefreshTrendingUseCase` (trusted path, seperti refill/run-slot/learning).
- `TrendingService.refreshTrending` DIHAPUS (satu-satunya duplikat live). `enqueueRefresh` &
  `getForUser` tetap (dipakai persona.service & controller GET /llm/trending).
- `TrendingSearchPort` pindah ke `ports/`; use case & adapter import dari ports (dependency arah benar).

### 2. Metrics: satu sumber formula, dua definisi per level

Pure module `analytics/metrics.ts` (tanpa IO — bukan use case; one adapter = hypothetical seam):

- `postEngagementRate(engagement, views)` — Post ER `engagement / views` (learning loop & baseline).
- `accountEngagementRate(engagement, impressions)` — Account ER `engagement / impressions` (persen, 1 desimal; dashboard).
- `followersDelta(prev, next)` — selisih followers.
- Unit-tested; JANGAN tulis ulang formula inline di worker/service/use case.

Pemakaian wajib:
- `analytics.worker` (4× ER inline) & `analytics.service` (ER + followersDelta) → panggil metrics module.
- `LearningDailyUseCase` (baseline ER & per-post ER) → panggil `postEngagementRate`.

CONTEXT.md di-update: **Post ER** vs **Account ER** (dua istilah per level).

## Consequences

- Tidak ada lagi dua jalur trending yang bisa drift; kontradiksi ADR-0008 ditutup.
- ER memiliki satu implementasi teruji per level; drift dashboard-vs-learning tidak mungkin terulang.
- `analytics.worker` (608) & `analytics.service` (368) menyusut; formula teruji.

## References

- Architecture review #2 (`/tmp/architecture-review-1786336225.html`) — kandidat #1 & #2
- CONTEXT.md — **Post ER** / **Account ER**
- ADR-0008 §3, ADR-0009

---

*Decision accepted by: Semar (Architect), Irfan (User) — grilling session 2026-08-10.*
