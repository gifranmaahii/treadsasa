---
name: threads-oauth
description: Use when working with Threads OAuth, token encryption, OAuth bridge, cookies, or refresh tokens. Do NOT use for generic auth questions.
---

# Threads OAuth — ThreadSage Implementation

## Auth Flow (Phase 4 — Nest-native)
- **Login**: NextAuth v5 (Auth.js) Credentials provider only — email + password
- **Session**: JWT strategy, stateless
- **Connect Threads**: Nest API langsung (bukan NextAuth OAuth provider)
  1. Settings page → `GET /api/v1/auth/threads` (Bearer) → `{ url }`
  2. `window.location.href = url` → Meta OAuth (full-page redirect)
  3. Meta redirects ke `/api/auth/threads/callback` (Next.js route handler)
  4. Route handler forwards `code` + `state` ke Nest `GET /api/v1/auth/threads/callback`
  5. Nest verifies signed state (HMAC), exchanges code, upsert `Account` table
  6. Redirect ke `/settings?connected=1` atau `?error=...`

## Critical fixes (do not regress)
| Issue | Fix |
|-------|-----|
| Threads API rejects `client_secret_basic` | Must use `client_secret_post` |
| No `token_type` in response | `token.conform` adds `token_type: "bearer"` |
| oauth4webapi ignores userinfo.params | Custom `request` with `access_token` query param |
| NextAuth v5 skips `client_id` | Explicitly include in authorization params |
| Middleware `getToken()` needs both | `secureCookie: true` + `cookieName: "__Secure-authjs.session-token"` |
| OAuth rewrite session (Phase 2 bug) | Nest-native flow bypasses NextAuth OAuth entirely. Signed HMAC state prevents replay. |

## Encryption
- `apps/api/src/modules/auth/encryption.service.ts` — AES-256-GCM
- Always encrypt refreshToken before DB write
- Persist refreshToken when Meta returns it

## Files
- `apps/web/src/app/api/auth/threads/callback/route.ts` — Meta callback handler
- `apps/web/src/lib/auth.config.ts` — only Credentials provider
- `apps/web/src/lib/auth.ts` — NextAuth init
- `apps/web/src/types/next-auth.d.ts` — session types (no Threads transient fields)
- `apps/api/src/modules/auth/auth.controller.ts` — `GET /auth/threads` (authorize), `GET /auth/threads/callback`
- `apps/api/src/modules/auth/auth.service.ts` — `signState`, `verifyState`, `handleOAuthCallback`, `upsertAccountFromTokens`
- `apps/api/src/modules/auth/encryption.service.ts` — AES-256-GCM
