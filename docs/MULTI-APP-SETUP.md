# Multi-App Meta OAuth Rotation (ADR-0016)

Melewati limit **25 akun tester per Meta app** dengan round-robin antar beberapa
Meta Developer App (target 5 app × 25 = 125 akun).

## Prasyarat

- Beberapa Meta app (masing-masing sudah aktif **Threads API product**).
- Tiap app: `THREADS_CLIENT_ID` + `THREADS_CLIENT_SECRET` (App Console →
  `App > Use Cases > Access the Threads API`).
- Tiap app: **Redirect Callback URL** didaftarkan → `https://<domain>/api/auth/threads/callback`
  (sama utk semua app; Meta mencocokkan redirect_uri per app).
- Akun Threads yang mau di-connect harus menjadi **Threads Tester** di app yang
  menanganinya (App Console → App Roles → Roles → Threads Tester → accept invite
  di akun Threads: Settings → Website permissions → Invites).

> Limit 25 tester per app bersifat **per app**. Begitu satu app penuh, connect
> berikutnya otomatis memakai app berikutnya (round-robin).

## Env

```bash
# Single app (backward compatible — cara lama tetap jalan)
THREADS_CLIENT_ID=xxxx
THREADS_CLIENT_SECRET=yyyy

# ATAU multi app (comma-separated, urutan index harus SAMA antara ID & SECRET)
THREADS_CLIENT_IDS=id1,id2,id3
THREADS_CLIENT_SECRETS=sec1,sec2,sec3

# Backend rotation: redis (default, atomic INCR multi-instance) | memory (single-replica)
APP_REGISTRY_BACKEND=redis
```

Mismatch jumlah `IDS` ≠ `SECRETS` → API **gagal boot** (fail-fast, jangan diabaikan).

## Cara kerja

1. `GET /auth/threads` (authorize) → `AppRegistryPort.nextApp()` rotasi index
   (INCR Redis, wrap-around) → URL OAuth memakai `client_id` app tsb; state HMAC
   membawa `appIndex`.
2. Callback → `getAppAt(appIndex)` → exchange code + long-lived token **dgn app
   yang sama** (wajib, bukan app "aktif" saat callback).
3. `upsertAccountFromTokens` menyimpan **ownership**: `connectedAppId` + `connectionOrder`
   (urutan akun ke-N utk app tsb) → distribusi terpantau tanpa SQL manual.
4. **Quota fallback**: kalau exchange gagal dengan error tester-limit
   (`OAuthException … maximum/limit users`) → `skipNext()` + retry SEKALI di app
   berikutnya + log `quota exhausted`.

## Observability

```bash
curl http://localhost:4000/api/v1/health
# → appRegistry: { mode: 'multi', apps: 3, currentIndex: 1, redisBacked: true }
```

## Mode degraded (tanpa Redis utk registry)

`APP_REGISTRY_BACKEND=memory` → rotation di memori proses (valid single-replica;
tidak shared antar instance). `redisBacked: false` di health.

> Catatan: Redis tetap dibutuhkan BullMQ (queue). "Redis mati total" bukan mode
> degraded yang didukung — infra queue ikut mati.

## Setup di laptop lain (dev OAuth + publish)

- Redirect URI tiap app harus **persis** `https://<tunnel-domain>/api/auth/threads/callback`
  (Meta resminya tidak menerima `localhost` — pakai tunnel https, mis. LocalXpose/ngrok/cloudflared).
- `NEXTAUTH_URL`, `CORS_ORIGIN`, `allowedDevOrigins` (next.config.ts) menunjuk ke
  domain tunnel; `S3_PUBLIC_URL` = tunnel publik MinIO (Meta wajib bisa fetch `image_url`).
- Semua secret dibuat baru di mesin tsb — jangan copy `.env` antar mesin.
