# ADR-0012: Web THREADS_LIMITS Single-Source + Publisher Port & Compliance

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-10 |
| **Authors** | Semar (Architect), Irfan (User), Reasonix (grilling session) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0010 (metrics), ADR-0011 (posts validation) |

---

## Context & Problem Statement

Architecture review #4 (2026-08-10):

1. **Web hardcoded batas domain** — `apps/web` meng-import `THREADS_LIMITS` **nol kali**; composer hardcode
   500 chars (×4), 5-segment cap, 4 poll options, 50 topic tag; calendar-view 500; post-preview konstanta lokal.
   BE sudah pakai `THREADS_LIMITS` (ADR-0011) → drift FE/BE nyata bila batas berubah.
2. **Publisher (903 LOC) masih shallow** — `handleCtaReply` memanggil `threadsClient.getPublishingLimit`
   langsung (bypass `PublishLimitPort` yang hanya dipakai schedule-engine); media-type regex duplikat 3×;
   blok enqueue post-metrics duplikat verbatim (doPublish ↔ doPublishCarousel); `parseThreadsApiError`
   (88 baris, subcode Meta) & disclosure-hashtag CTA 0 spec; aturan token (190/OAuth/401) juga
   di-duplikasi `analytics.worker.isTokenExpired`.

## Decision

### 1. Web: satu sumber batas

- `apps/web` dependensi += `@threadsage/shared` (workspace).
- composer / calendar-view / post-preview memakai `THREADS_LIMITS` (MAX_TEXT_LENGTH, MAX_THREAD_SEGMENTS,
  MIN/MAX_POLL_OPTIONS, MAX_TOPIC_TAG_LENGTH); konstanta lokal (`charLimit`, `MAX_TEXT_LENGTH`) dihapus.

### 2. Publisher: port + use case + pure taxonomy

- (a) **Prefactor**: `PublishLimitPort` dipakai publisher (bukan `threadsClient.getPublishingLimit` langsung);
  `mediaTypeFromUrl` jadi shared; helper enqueue post-metrics dedup (doPublish ↔ doPublishCarousel).
- (b) **`CtaReplyUseCase`** (murni, `LLMClientPort` + `PublishLimitPort`): teks reply = prompt +
  disclosure hashtag per tipe (`ctaLinkType`) + fallback; worker tinggal publish container.
- (c) **Pure module error taxonomy** (`threads-api-error.ts`): `parseThreadsApiError` + aturan token
  (`isTokenExpiredRule`) — dipakai publisher & analytics.worker (dedup 190/OAuth/401).
- Unit test: disclosure per tipe (affiliate/sponsor/own/bio) + fallback; subcode 463/467/401/403/rate-limit/5xx
  + token rules; mediaTypeFromUrl 3 tipe.

## Consequences

- Batas post punya satu sumber di seluruh stack (FE + BE); drift tidak mungkin terulang.
- Publisher tidak lagi bypass port-nya sendiri; CTA & error taxonomy (Meta-compliance) teruji.
- Aturan token satu sumber (publisher + analytics).

## References

- Architecture review #4 (`/tmp/architecture-review-1786339970.html`) — kandidat #1 & #2
- CONTEXT.md — **Post Draft validation**, **CTA burst guard**
- ADR-0010, ADR-0011

---

*Decision accepted by: Semar (Architect), Irfan (User) — grilling session 2026-08-10.*
