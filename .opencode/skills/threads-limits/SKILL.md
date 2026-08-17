---
name: threads-limits
description: Use when editing Threads post text limits, composer maxLength, media upload constraints, THREADS_LIMITS, or Prisma VarChar. Do NOT use for general configuration questions.
---

# Threads Limits — Domain Reference

## Text
- Max 500 characters (`THREADS_LIMITS.MAX_TEXT_LENGTH`)
- Prisma: `@db.VarChar(500)`
- UI: never use `maxLength={600}` or higher

## Media
- Images: jpeg, png, gif only
- Video: mp4 only
- Max file size: 100MB (`THREADS_LIMITS`)
- Source of truth: `packages/shared/src/constants/threads-limits.ts`
