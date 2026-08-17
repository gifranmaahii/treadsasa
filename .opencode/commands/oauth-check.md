---
description: Audit Threads OAuth config against known gaps and fixes
agent: plan
---

Read these files and check against known gaps + AGENT-CHANGELOG:

- `apps/web/src/app/api/auth/[...nextauth]/auth.config.ts`
- `apps/api/src/modules/auth/encryption.service.ts`
- `apps/web/src/middleware.ts`
- `apps/web/next.config.ts`

Checklist:
- client_secret_post auth method (not client_secret_basic)
- token.conform adds token_type: bearer
- userinfo.request uses custom fetch with access_token query
- EncryptionService encrypts refreshToken before DB write
- Middleware has secureCookie + cookieName
- allowedDevOrigins set for tunnel HMR
- No hardcoded secrets in config files

Report any regression or gap. Do not edit files.
