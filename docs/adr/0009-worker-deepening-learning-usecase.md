# ADR-0009: Worker Deepening — Dead-Weight Removal + Learning Use Case

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-10 |
| **Authors** | Semar (Architect), Irfan (User), Reasonix (grilling session) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0008 (DDD LLM Module Refactor) |

---

## Context & Problem Statement

ADR-0008 mendalamkan `modules/llm` (ports → adapters → usecases → orchestrator), tetapi hanya
menangkap jalur **refill/run-slot**. Pasca migrasi:

1. **Dead parity weight** — `ai-automation.worker.ts` (1301 LOC) masih menyimpan ~500 baris
   private method yang **unreachable** (`refill`, `runSlot`, `generateAndSchedulePost`,
   `shouldUseCta`, `shouldUseBio`, `nextCtaLink`, `shouldAttachImage`, `pickPersonaImage`,
   `pickTopic`, `lastSuccessfulPost`, `freshTrending`, `cancelAccountJobs`, `scheduleNextRefill`).
   Duplikat dari use case yang sudah live, dan keduanya **drift** (worker query burst guard 2× DB,
   use case 1×) — sumber bug laten.
2. **Learning loop masih shallow & untested** — `runLearning` (173 baris, 6 sub-step) +
   `summarizeLearningNotes` + `analyzePerformance` + `summarizeInsights` semuanya di worker,
   **0 spec**. Port `AiLearningRunRepository` sudah terdaftar tapi **yatim** (tidak ada consumer).
3. **N+1 metrics** — worker query analytics per post (1 query/post); migrasi membuka kesempatan
   batch query (satu `findMany ... IN postIds`).

## Decision

### 1. Hapus semua dead weight di worker (parity duplication)

Hapus seluruh private method yang terbukti unreachable (verifikasi grep per method).
Worker turun 1301 → ~800 LOC. Helper yang masih dipakai (bootstrap `enqueueRefill`,
`scheduleNextLearning`, `withAccountLock`) tetap. **Deletion test**: menghapusnya
mengkonsentrasi kompleksitas di use cases — tidak memindahkannya.

### 2. LearningDailyUseCase (seam penuh, use case menulis DB via ports)

Satu use case `LearningDailyUseCase` (pola `ScheduleEngineService`/`RefillScheduleUseCase`):

- **Fetch**: post PUBLISHED 7 hari + metrik via **batch query** (fix N+1) —
  `PostRepository.findPublishedWithMetrics(accountId, since, take)`.
- **Diagnosis**: skor per post vs baseline (views & ER 7d trailing) → top 3 / bottom 3,
  klasifikasi ABOVE / AT / BELOW.
- **Summarize + analyze**: LLM via `LLMClientPort` (prompt-echo strip di `learning-notes.ts`).
- **Persistence penuh via ports**: `AiLearningRunRepository.create` +
  `AiPersonaRepository.update` (append learningNotes, cap 2000 via `clipToCharLimit`) +
  `AiAutomationRepository.updateLastRunAt`.
- **Worker**: `process('learning-daily')` → panggil use case (langsung, trusted path, seperti
  refill/run-slot di ticket 06); hapus `runLearning`/`summarizeLearningNotes`/
  `analyzePerformance`/`summarizeInsights` dari worker. Self-schedule `scheduleNextLearning`
  pindah ke orchestrator/use case (pola `scheduleNextRefill`).

### 3. Test & gate

- Unit test mock: baseline classification (ABOVE/AT/BELOW), prompt-echo strip,
  notes cap 2000, skip `no_posts`, LLM summarize call.
- Gate: `pnpm --filter @threadsage/api lint && test && build`; restart worker;
  E2E: worker boot + `learning-daily` job diproses via use case.

## Consequences

- Worker jadi tipis (~800 → setelah #1 ~500 LOC) dan berperilaku sebagai orkestrasi queue saja.
- Learning loop menjadi domain teruji (spec use case) dengan locality satu bounded context.
- N+1 metrics query hilang.
- `AiLearningRunRepository` (orphaned sejak ADR-0008) akhirnya punya consumer.

## References

- ADR-0008: DDD LLM Module Refactor (tickets 01–07, commit `2f4575c`)
- Architecture review 2026-08-10 (`/tmp/architecture-review-1786314468.html`) — kandidat #1 & #2
- CONTEXT.md: istilah **Learning Loop**, **Baseline**, **Slot Obsolete**, **CTA burst guard**

---

*Decision accepted by: Semar (Architect), Irfan (User) — grilling session 2026-08-10.*
