# ADR-0016: Multi-App Meta OAuth Rotation (Port + Pure Rotation + Env Parser)

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-11 |
| **Authors** | Semar (Architect), Irfan (User), Reasonix (grilling session) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0008…0015 (pola ports/adapters, pure functions, single-source, observability) |

---

## Context & Problem Statement

Plan `.opencode/memory-bank/active.md` (P0–P7): round-robin rotation multi Meta Developer App untuk
melewati limit 25 akun tester per app (target 5 apps → 125 akun). `auth.service.authorize()` saat ini membaca
`THREADS_CLIENT_ID/SECRET` langsung dari env — multi-app akan menabrak ini; fallback degraded (Redis mati) dan
quota-exhaustion (25 akun penuh) butuh jalur yang testable.

## Decision

1. **AppRegistry = port + 2 adapter**: `AppRegistryPort` (getClientId/getClientSecret/nextApp/skipNext/peekStats)
   → `RedisRotationAdapter` (INCR atomic di Redis) + `InMemoryRotationAdapter` (fallback degraded, P5).
   `AuthService` inject port, bukan env.
2. **Rotation = pure function**: `nextIndex(current, total)` + wrap-around di pure module (spec deterministik);
   index persist via `INCR` Redis (atomic, multi-instance aman); total=1 → single-app no-op.
3. **Env parser single-source**: `parseAppConfig(env)` pure → `{apps, mode}`; mismatch ids≠secrets → **gagal cepat**
   saat boot (validationSchema ADR-0015); trim/empty-filter; fallback single; spec.
4. **Ownership & observability**: `connectedAppId` & `connectionOrder` di-set di `upsertAccountFromTokens`
   (via port, satu seam; distribution = round-robin); `getStats()` di port → health `{appRegistry:{mode,apps,
   currentIndex,redisBacked}}` (tanpa endpoint baru).
5. **Quota fallback (P5)**: error quota di-map via `threads-api-error` taxonomy → `skipNext()` + retry sekali
   di app berikutnya + log/stats.

Redis access: adapter reuse client dari BullMQ queue (koneksi sudah ada, tanpa dep baru).

## Consequences

- Rotation, degraded mode, env config, quota-fallback semua mock-testable (bukan if/else inline).
- Config drift (ids ≠ secrets) terdeteksi saat boot; single-app tetap bekerja (backward compatible).
- Distribution & quota health terpantau via `/health` — tidak butuh SQL manual (P4).

## References

- Architecture review #9 (`/tmp/architecture-review-1786398601.html`)
- Plan `.opencode/memory-bank/active.md` (P0–P7)
- CONTEXT.md — **App Rotation** (baru)
- ADR-0008…0015

---

*Decision accepted by: Semar (Architect), Irfan (User) — grilling session 2026-08-11.*
