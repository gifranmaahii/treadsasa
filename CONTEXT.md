# ThreadSage — Domain Glossary (CONTEXT.md)

Istilah domain & arsitektur yang dipakai konsisten di kode, docs, dan diskusi agent.

## Automation & Scheduling

- **Automation** — konfigurasi AI auto-post per akun Threads: `postsPerDay`, `preferredTimes`, `timezone`, rates (`ctaRate`/`bioRate`), `withImages`, persona terikat.
- **Refill** — pre-generate post AI untuk horizon 3 hari (`HORIZON_DAYS`): isi slot kosong, dedupe non-DRAFT, enqueue run-slot safety net, self-schedule refill besok.
- **Run Slot** — safety net: saat slot tiba dan belum ada post, generate 1 post tepat waktu. Re-validasi slot vs jadwal terbaru → **slot obsolete** (skipped, tidak generate).
- **Slot Obsolete** — run-slot lama yang tidak lagi cocok dgn `preferredTimes`/`postsPerDay` terbaru (config berubah) → di-skip.
- **Skip Slot** — slot yang sengaja di-cancel user (`AiAutomationSkip`) → tidak diisi ulang.
- **Dedupe non-DRAFT** — slot dianggap terisi bila ada post berstatus selain `DRAFT` (anti double-post saat race `publish:auto` vs refill/run-slot).

## Persona & Konten

- **Persona** — identitas AI yang menulis konten: niche, voiceStyle, bio, language, targetAudience, learningNotes, trendNote, goals, links CTA.
- **Learning Loop** — loop harian: ambil post PUBLISHED 7 hari + metrik → skor vs **baseline** → ringkas learning notes (LLM) → analisa performa → simpan `AiLearningRun` + append `learningNotes` (cap 2000). Seam: `LearningDailyUseCase`.
- **Baseline** — rata-rata views & engagement rate 7 hari trailing; klasifikasi post ABOVE / AT / BELOW baseline.
- **Engagement Rate** — dua definisi per level (jangan dicampur):
  - **Post ER** — `engagement / views` per post (likes+replies+reposts+quotes dibagi views) — dipakai learning loop & baseline.
  - **Account ER** — `engagement / impressions` per akun (persen, dibulatkan 1 desimal) — dipakai dashboard snapshot analytics.
  - Satu sumber implementasi: pure module `analytics/metrics.ts` (unit-tested); jangan tulis ulang formula inline.
- **CTA burst guard** — maks 2 dari 3 post terakhir boleh ber-CTA (anti-spam Meta): roll `ctaRate`/`bioRate` dinonaktifkan bila 2+/3 recent post punya CTA.
- **Use-once image lock** — gambar folder persona dipakai sekali lalu terkunci selama post aktif (SCHEDULED/PUBLISHING/PUBLISHED); stok habis → text-only.

## Arsitektur (vocab /codebase-design)

- **Port** — abstract-class token DI di `modules/llm/ports` (Persona/Automation/ScheduledPost/Post/Queue/Media/Skip/PublishLimit/LlmLog/Account).
- **Adapter** — implementasi Prisma/BullMQ/Threads di `modules/llm/adapters`.
- **Use Case** — logika murni, mock-testable, di `modules/llm/usecases`; menulis DB hanya via ports.
- **Orchestrator** — koordinasi use case + persistensi orchestration (draft save, LLM log), tanpa business logic; controller & worker hanya bicara ke orchestrator.
- **Worker** — proses BullMQ yang TIPIS: hanya dispatch queue. Bahkan bootstrap (enqueue refill/learning/trending) berjalan via `AutomationOrchestrator.bootstrap()`/QueuePort — worker tidak memegang prisma untuk urusan domain.
- **Post Draft validation** — satu sumber aturan draft post (`validatePostDraft`, pakai `THREADS_LIMITS`) dipakai create & update; jangan hardcode batas.
- **Threads limits single-source** — batas (500 char, 5 segmen, poll 2–4, topic tag 50) HANYA dari `THREADS_LIMITS` (@threadsage/shared), di BE dan FE; jangan hardcode di komponen.
- **Publisher compliance** — publishing-limit HANYA lewat `PublishLimitPort`; teks CTA-reply lewat `CtaReplyUseCase` (disclosure hashtag per tipe); error/token taxonomy di pure module `threads-api-error` (dipakai publisher & analytics).
- **Analytics Snapshot** — representasi metrik harian per akun (`AnalyticsSnapshot`): backfill 90 hari + snapshot harian + sync profile/recent posts; alur domain HANYA lewat `AnalyticsUseCase` (ports), bukan inline di worker/service. Satu konvensi enqueue 'daily'.
- **Skip Slot write** — pembatalan slot user ditulis lewat `AiAutomationSkipRepository.create` (P2002 dedupe), bukan inline.
- **Draft assembly (web)** — payload draft post (segmen + threadId + limits) dibangun SATU kali (`buildDraftPayload`) dipakai publish & schedule (semua branch); jangan duplikat di handler.
- **Persona port** — CRUD persona HANYA lewat port/usecase (bukan service raw-prisma); enforcement CTA-link dekat `CtaLink`.
- **Trending single path** — refresh & read trending HANYA lewat use case (bukan service); `TrendingService` tidak dipakai.
- **Webhook integrity** — event Threads (follows/status_updates/posts) dipetakan & di-persist (tidak ada yang di-drop); POST diverifikasi HMAC; unknown di-log.
- **Enqueue single path** — publish & analytics HANYA lewat `QueuePort` (jobId kanonik `analytics-daily-{id}-{dateKey}`); jangan enqueue manual di service/worker.
- **Secrets** — env validation wajib (tanpa fallback kosong); OAuth state pakai constant-time compare.
- **App Rotation** — round-robin multi Meta app (5 × 25 tester = 125 akun): HANYA lewat `AppRegistryPort` (RedisRotationAdapter + InMemory fallback); rotation index pure + INCR atomic; `connectedAppId`/`connectionOrder` di-set saat upsert akun; quota fallback = taxonomy + skipNext.
