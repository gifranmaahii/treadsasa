# ADR-0015: Full-Codebase Hardening — Audit 100% (Correctness, Security, Webhooks, Web, Spec Debt)

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-10 |
| **Authors** | Semar (Architect), Irfan (User), Reasonix (grilling session) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0008…0014 |

---

## Context & Problem Statement

Audit 100% (4 sub-scan: auth/client/webhooks · web/FE · service/config · worker/orchestrator/infra) menemukan
friction di luar lapisan yang sudah di-deepen — termasuk dua bug kelas P0 (enqueue analytics bisa double-run;
webhooks drop 3 dari 5 tipe event) dan satu celah keamanan (OAuth state forgeable).

## Decision (A–H, scope penuh)

- **A — Enqueue & N+1 (P0):** satu helper enqueue publish (adapter) dipakai schedule & posts; jobId analytics
  disatukan `analytics-daily-{id}-{dateKey}` (bootstrap ikut dateKey); listPostAnalytics batch; live-Meta loop
  getOverview paralel.
- **B — Dead sweep + inverted deps:** hapus syncAccountProfile, getSignedUrl, getPeriodEngagement, 3 @deprecated,
  orchestrator refreshTrending, enqueueAnalytics; pindah `shouldCancelJob` & `isTokenExpiredRule` ke `common/`.
- **C — Cross-service ownership/contract:** schedule.cancel pakai publish helper (bukan mutasi post langsung);
  publish:now dedup; shape media disatukan (flatten, schedule & posts sama); hapus double media-query &
  double scheduledPost-write di posts.
- **D — Auth security:** spec `refreshAccessToken`/`verifyState`/`getSession`; constant-time compare; secret wajib
  (env validation — HAPUS fallback kosong); centralize secret resolution; hapus JWT issuance ganda (web signApiToken
  vs Nest).
- **E — Webhooks (P0):** spec mapping semua 5 tipe; resolusi akun utk follows/status_updates; persist & log unknown;
  verifikasi HMAC signature pada POST (tidak hanya GET verify-token).
- **F — Web:** extract pure logic composer (audience parsing, segment split, spoiler slicing) ke lib/ + unit test;
  tambah jsdom/testing-library utk component test; sweep hardcode limits sisa; validasi upload MAX_MEDIA_SIZE.
- **G — Service terakhir di luar struktur:** reference-analysis & threads-profile persona write → port; publisher
  auth refresh → port, LLM log → LlmLogPort, CTA path spec.
- **H — Spec debt + infra:** spec inti (accounts/media/export/analytics.service/health/ai-automation.worker/
  orchestrators); env validationSchema; health cek queue/redis; dedup queue register ×4; catat limitasi mutex
  process-local (single-replica) di docs.

## Consequences

- P0 correctness & security ditutup; webhooks tidak lagi menelan event; enqueue satu jalur.
- Persona/analytics/taxonomy seluruhnya via ports; tidak ada service di luar struktur.
- Web dapat di-test per-komponen; env & health tidak buta.
- Tinggal tail kecil utk klaim "sesuai PoSD" penuh (design-it-twice, komentar, observability lanjutan — luar ADR ini).

## References

- Architecture review #8 / full-codebase audit (`/tmp/architecture-review-1786357968.html`)
- PoSD (Ousterhout) vs hexagonal/DDD/modular-monolith 2025–2026 — tavily research
- CONTEXT.md — **Threads limits single-source**, **Persona port**, **Analytics Snapshot**

---

*Decision accepted by: Semar (Architect), Irfan (User) — grilling session 2026-08-10.*
