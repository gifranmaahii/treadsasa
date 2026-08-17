# 🏗️ ThreadSage — Technical Architecture Document

| **Field** | **Detail** |
|-----------|------------|
| **Product** | ThreadSage — Social Media Manager for Threads by Meta |
| **Status** | Draft v1.0 |
| **Date** | 2026-08-01 |
| **Author** | Yudhistira (Tech Lead) |
| **PRD Reference** | [PRD.md](./PRD.md) |
| **Stack** | Next.js 16 + NestJS 11 + Prisma 7 + PostgreSQL + Bull + Redis |

---

## 📋 Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Monorepo Structure](#2-monorepo-structure)
3. [Database Schema (Prisma Models)](#3-database-schema-prisma-models)
4. [API Design (REST Endpoints)](#4-api-design-rest-endpoints)
5. [Auth Flow — Meta OAuth 2.0 + Session Management](#5-auth-flow--meta-oauth-20--session-management)
6. [LLM Integration Pattern](#6-llm-integration-pattern)
7. [Scheduling Architecture (Bull/Redis Queue)](#7-scheduling-architecture-bullredis-queue)
8. [File / Media Upload Strategy](#8-file--media-upload-strategy)
9. [Error Handling & Rate Limiting Strategy](#9-error-handling--rate-limiting-strategy)
10. [Deployment Architecture](#10-deployment-architecture)

---

## 1. Architecture Overview

### High-Level System Diagram

```
┌─────────────────────────────────────────────────────────────────────┐
│                        Browser (User)                               │
└──────────────────────────┬──────────────────────────────────────────┘
                           │ HTTPS
                           ▼
┌──────────────────────────────────────────────────────────────────────┐
│                       🌐 CDN / Load Balancer                         │
└──────────────────────────────────────────────────────────────────────┘
                           │
                           ▼
┌──────────────────────────────────────────────────────────────────────┐
│  ┌─────────────────────┐          ┌─────────────────────────────┐   │
│  │   Next.js 16 App     │◄────────►│     NestJS 11 API           │   │
│  │   (apps/web)         │  REST    │     (apps/api)              │   │
│  │                      │  API     │                             │   │
│  │  • Dashboard UI      │  Calls   │  • Auth Module              │   │
│  │  • Content Composer  │          │  • Threads Module           │   │
│  │  • Media Library UI  │          │  • Analytics Module         │   │
│  │  • Schedule Calendar │          │  • Content Module           │   │
│  │  • LLM Generate UI   │          │  • Media Module             │   │
│  │  • Auth Pages        │          │  • LLM Module               │   │
│  └──────────┬───────────┘          │  • Schedule Module          │   │
│             │                      │  • Export Module            │   │
│             │ NextAuth.js          │  • Webhook Module           │   │
│             │ (session mgmt)       └──────────┬──────────────────┘   │
│             │                                 │                      │
└─────────────┼─────────────────────────────────┼──────────────────────┘
              │                                 │
              ▼                                 ▼
┌──────────────────────────┐    ┌──────────────────────────────────┐
│     PostgreSQL            │    │          Redis                   │
│                           │    │                                  │
│  • Users & Accounts       │    │  • Session cache                 │
│  • Posts & Drafts         │    │  • Bull queue backend            │
│  • Scheduled Posts        │    │  • Rate limit counters           │
│  • Media metadata         │    │  • LLM response cache            │
│  • Analytics snapshots    │    │  • OAuth state store             │
│  • LLM generation logs    │    │                                  │
└───────────────────────────┘    └──────────────────────────────────┘
                                           │
                                           ▼
                              ┌──────────────────────────┐
                              │     Bull Queue Workers    │
                              │                          │
                              │  • Post Publisher Worker  │
                              │  • Analytics Fetcher      │
                              │  • Media Status Poller    │
                              │  • Webhook Subscriber     │
                              └──────────────────────────┘

        ┌────────────────────────────────────────────────────────┐
        │                  External Services                      │
        │                                                         │
        │  • Meta Threads API ──── OAuth 2.0 + Graph API         │
        │  • OpenAI / LLM API ──── Content generation             │
        │  • S3 / CDN ──────────── Media file storage             │
        └─────────────────────────────────────────────────────────┘
```

### Key Architectural Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| **Monorepo** | pnpm workspaces + Turborepo | Shared types, DTOs, configs between frontend & backend |
| **Backend Framework** | NestJS 11 | Modular architecture, decorators, DI — perfect for complex domains |
| **ORM** | Prisma 7 | Type-safe queries, migrations, great DX with NestJS |
| **Queue** | Bull + Redis | Battle-tested scheduling, delayed jobs, retries |
| **Auth** | NextAuth.js v5 (Auth.js) | Built-in OAuth provider support, session management |
| **File Storage** | S3-compatible (local MinIO dev) | Public URLs needed by Threads API, scalable |
| **API Style** | REST (not GraphQL) | Simpler caching, fewer client deps, sufficient for CRM-style app |
| **Background Jobs** | Bull workers (separate process) | Decouple scheduling from API response time |

---

## 2. Monorepo Structure

```
socmed-manager/
├── apps/
│   ├── web/                              # Next.js 16 Frontend
│   │   ├── src/
│   │   │   ├── app/                      # App Router (Next.js 16)
│   │   │   │   ├── (auth)/               # Login, OAuth callback
│   │   │   │   │   ├── login/
│   │   │   │   │   └── auth/callback/
│   │   │   │   ├── (dashboard)/          # Authenticated routes
│   │   │   │   │   ├── dashboard/
│   │   │   │   │   ├── posts/
│   │   │   │   │   ├── schedule/
│   │   │   │   │   ├── media/
│   │   │   │   │   ├── analytics/
│   │   │   │   │   └── settings/
│   │   │   │   ├── api/                  # NextAuth API routes
│   │   │   │   │   ├── auth/
│   │   │   │   │   │   └── [...nextauth]/
│   │   │   │   │   └── webhooks/
│   │   │   │   └── layout.tsx
│   │   │   ├── components/
│   │   │   │   ├── ui/                   # shadcn/ui components
│   │   │   │   ├── dashboard/
│   │   │   │   ├── posts/
│   │   │   │   ├── schedule/
│   │   │   │   ├── media/
│   │   │   │   ├── analytics/
│   │   │   │   └── shared/
│   │   │   ├── hooks/                    # Custom React hooks
│   │   │   ├── lib/                      # API client, utilities
│   │   │   │   ├── api-client.ts         # Axios/fetch wrapper
│   │   │   │   ├── utils.ts              # formatters, helpers
│   │   │   │   └── validators.ts
│   │   │   ├── stores/                   # Zustand/state stores
│   │   │   └── types/                    # Frontend-specific types
│   │   ├── public/
│   │   ├── next.config.ts
│   │   ├── tailwind.config.ts
│   │   ├── postcss.config.mjs
│   │   ├── components.json               # shadcn config
│   │   └── package.json
│   │
│   └── api/                              # NestJS 11 Backend
│       ├── src/
│       │   ├── main.ts                   # Entry point, bootstrap
│       │   ├── app.module.ts             # Root module
│       │   ├── common/                   # Shared utilities
│       │   │   ├── decorators/
│       │   │   ├── filters/              # Exception filters
│       │   │   ├── guards/               # Auth guards
│       │   │   ├── interceptors/         # Logging, transform
│       │   │   ├── pipes/                # Validation pipes
│       │   │   ├── middleware/
│       │   │   └── constants/
│       │   ├── config/                   # Configuration modules
│       │   │   ├── database/
│       │   │   ├── redis/
│       │   │   ├── queue/
│       │   │   └── storage/
│       │   ├── modules/
│       │   │   ├── auth/                 # Auth module
│       │   │   │   ├── auth.module.ts
│       │   │   │   ├── auth.controller.ts
│       │   │   │   ├── auth.service.ts
│       │   │   │   ├── strategies/
│       │   │   │   │   └── threads.strategy.ts
│       │   │   │   └── dto/
│       │   │   ├── threads/              # Meta Threads API client
│       │   │   │   ├── threads.module.ts
│       │   │   │   ├── threads.service.ts
│       │   │   │   ├── threads.client.ts    # HTTP client wrapper
│       │   │   │   └── interfaces/
│       │   │   ├── accounts/             # Connected Threads accounts
│       │   │   │   ├── accounts.module.ts
│       │   │   │   ├── accounts.controller.ts
│       │   │   │   ├── accounts.service.ts
│       │   │   │   └── dto/
│       │   │   ├── posts/                # Post CRUD + publishing
│       │   │   │   ├── posts.module.ts
│       │   │   │   ├── posts.controller.ts
│       │   │   │   ├── posts.service.ts
│       │   │   │   └── dto/
│       │   │   ├── schedule/             # Scheduling engine
│       │   │   │   ├── schedule.module.ts
│       │   │   │   ├── schedule.controller.ts
│       │   │   │   ├── schedule.service.ts
│       │   │   │   └── dto/
│       │   │   ├── analytics/            # Analytics & insights
│       │   │   │   ├── analytics.module.ts
│       │   │   │   ├── analytics.controller.ts
│       │   │   │   ├── analytics.service.ts
│       │   │   │   └── dto/
│       │   │   ├── media/                # Media library
│       │   │   │   ├── media.module.ts
│       │   │   │   ├── media.controller.ts
│       │   │   │   ├── media.service.ts
│       │   │   │   └── dto/
│       │   │   ├── llm/                  # LLM content generation
│       │   │   │   ├── llm.module.ts
│       │   │   │   ├── llm.controller.ts
│       │   │   │   ├── llm.service.ts
│       │   │   │   ├── llm.client.ts       # OpenAI-compatible client
│       │   │   │   └── prompts/
│       │   │   │       └── templates.ts
│       │   │   ├── export/               # CSV/PDF export
│       │   │   │   ├── export.module.ts
│       │   │   │   ├── export.controller.ts
│       │   │   │   └── export.service.ts
│       │   │   └── webhooks/             # Threads webhook handler
│       │   │       ├── webhooks.module.ts
│       │   │       ├── webhooks.controller.ts
│       │   │       └── webhooks.service.ts
│       │   └── workers/                  # Bull queue workers
│       │       ├── publisher.worker.ts
│       │       ├── analytics.worker.ts
│       │       ├── media-status.worker.ts
│       │       └── worker.module.ts
│       ├── prisma/
│       │   ├── schema.prisma
│       │   ├── migrations/
│       │   └── seed.ts
│       ├── test/
│       ├── nest-cli.json
│       ├── tsconfig.json
│       └── package.json
│
├── packages/
│   ├── shared/                           # Shared types, DTOs, constants
│   │   ├── src/
│   │   │   ├── types/
│   │   │   │   ├── auth.types.ts
│   │   │   │   ├── post.types.ts
│   │   │   │   ├── analytics.types.ts
│   │   │   │   └── media.types.ts
│   │   │   ├── constants/
│   │   │   │   ├── threads-limits.ts     # 500 char, rate limits
│   │   │   │   └── permissions.ts
│   │   │   ├── dto/
│   │   │   │   ├── post.dto.ts
│   │   │   │   ├── schedule.dto.ts
│   │   │   │   └── analytics.dto.ts
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   └── config/                           # Shared configs
│       ├── eslint-config/               # ESLint presets
│       ├── tsconfig/                    # Base tsconfigs
│       └── tailwind-config/             # Shared Tailwind theme
│
├── docker/
│   ├── Dockerfile.web
│   ├── Dockerfile.api
│   ├── Dockerfile.worker
│   └── docker-compose.yml               # Postgres, Redis, MinIO, API, Web
│
├── docs/
│   ├── PRD.md
│   ├── ARCHITECTURE.md                  # ← This file
│   └── API.md                           # API contract (auto-generated)
│
├── .github/
│   └── workflows/
│       ├── ci.yml                       # Lint, test, build
│       └── deploy.yml                   # CD pipeline
│
├── pnpm-workspace.yaml
├── turbo.json
├── package.json
├── .env.example
├── .eslintrc.js
├── .prettierrc
├── .gitignore
└── README.md
```
---

## 3. Database Schema (Prisma Models)

### Entity Relationship Diagram (Text)

```
User 1──╼ N Account
Account 1──╼ N Post
Account 1──╼ N AnalyticsSnapshot
Post 1──╼ 1 ScheduledPost (optional)
Post N──╼ N Media (via PostMedia join)
Media 1──╼ N PostMedia
User 1──╼ N Draft
Draft 1──╼ N Media (via DraftMedia join)
User 1──╼ N LLMGenerationLog
Account 1──╼ N WebhookEvent
```

### Prisma Schema

```prisma
// apps/api/prisma/schema.prisma

generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["postgresqlExtensions"]
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  extensions = [pgcrypto, citext]
}

// ─────────────────────────
// User & Authentication
// ─────────────────────────

model User {
  id            String    @id @default(cuid())
  email         String?   @unique
  name          String?
  image         String?
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  // Relations
  accounts      Account[]
  posts         Post[]
  drafts        Draft[]
  media         Media[]
  schedules     ScheduledPost[]
  llmGenerations LLMGenerationLog[]
  sessions      Session[]
  WebhookEvent  WebhookEvent[]
}

model Account {
  id                String   @id @default(cuid())
  userId            String
  type              String   // "oauth"
  provider          String   // "threads"
  providerAccountId String   // Threads user ID

  // OAuth tokens — encrypted at rest
  accessToken       String   // Encrypted AES-256
  refreshToken      String?  // Encrypted AES-256
  expiresAt         Int?     // Token expiry timestamp
  tokenType         String?  // "Bearer"
  scope             String?  // Requested scopes

  // Threads account metadata
  threadsUsername   String?
  threadsName       String?
  threadsImage      String?
  threadsFollowerCount Int? @default(0)

  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt

  // Relations
  user              User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  posts             Post[]
  analyticsSnapshots AnalyticsSnapshot[]
  WebhookEvent      WebhookEvent[]

  @@unique([provider, providerAccountId])
  @@index([userId])
}

model Session {
  id            String   @id @default(cuid())
  sessionToken  String   @unique
  userId        String
  expires       DateTime
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
}

// ─────────────────────────
// Posts & Content
// ─────────────────────────

model Post {
  id              String   @id @default(cuid())
  accountId       String
  userId          String
  threadsPostId   String?  @unique // ID from Threads API after publish
  text            String   @db.VarChar(500) // Threads 500 char limit
  mediaUrls       String[] // Array of public URLs (JSON array)
  status          PostStatus @default(DRAFT)
  permalink       String?  // URL to the published Threads post
  errorMessage    String?  // If publish failed
  createdAt       DateTime @default(now())
  publishedAt     DateTime?
  updatedAt       DateTime @updatedAt

  // Relations
  account         Account  @relation(fields: [accountId], references: [id], onDelete: Cascade)
  user            User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  scheduledPost   ScheduledPost?
  media           PostMedia[]

  @@index([accountId])
  @@index([userId])
  @@index([status])
  @@index([createdAt])
}

enum PostStatus {
  DRAFT
  SCHEDULED
  PUBLISHING
  PUBLISHED
  FAILED
}

model ScheduledPost {
  id            String    @id @default(cuid())
  postId        String    @unique
  userId        String
  accountId     String
  scheduledAt   DateTime
  status        ScheduleStatus @default(PENDING)
  jobId         String?   // Bull job ID for tracking
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt

  // Relations
  post          Post      @relation(fields: [postId], references: [id], onDelete: Cascade)
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([scheduledAt, status])
  @@index([accountId])
}

enum ScheduleStatus {
  PENDING
  PROCESSING
  COMPLETED
  FAILED
  CANCELLED
}

model Draft {
  id        String   @id @default(cuid())
  userId    String
  title     String?
  text      String   @db.VarChar(500)
  mediaUrls String[]
  tone      String?  // "professional", "casual", "humorous", etc.
  topic     String?  // Topic used for LLM generation
  source    DraftSource @default(MANUAL)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([source])
}

enum DraftSource {
  MANUAL
  LLM_GENERATED
}

// ─────────────────────────
// Media Library
// ─────────────────────────

model Media {
  id          String     @id @default(cuid())
  userId      String
  filename    String
  originalName String
  mimeType    String     // image/jpeg, image/png, video/mp4, image/gif
  size        Int        // bytes
  width       Int?
  height      Int?
  url         String     // Public S3/CDN URL
  thumbnailUrl String?
  alt         String?
  createdAt   DateTime   @default(now())
  updatedAt   DateTime   @updatedAt

  user        User       @relation(fields: [userId], references: [id], onDelete: Cascade)
  posts       PostMedia[]

  @@index([userId])
  @@index([mimeType])
}

model PostMedia {
  postId  String
  mediaId String
  order   Int      @default(0) // Display order

  post    Post     @relation(fields: [postId], references: [id], onDelete: Cascade)
  media   Media    @relation(fields: [mediaId], references: [id], onDelete: Cascade)

  @@id([postId, mediaId])
}

// ─────────────────────────
// Analytics
// ─────────────────────────

model AnalyticsSnapshot {
  id            String   @id @default(cuid())
  accountId     String
  date          DateTime @db(date) // Snapshot date (daily)
  followersCount Int?
  followersDelta Int?    // Change from previous day
  impressions   Int?
  reach         Int?
  engagement    Int?     // Total engagement (likes + replies + reposts + quotes)
  engagementRate Float?  // engagement / impressions * 100
  profileViews  Int?
  createdAt     DateTime @default(now())

  account       Account  @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@unique([accountId, date])
  @@index([accountId, date])
}

model PostAnalytics {
  id        String   @id @default(cuid())
  postId    String   // References threadsPostId on Post
  accountId String
  date      DateTime @default(now())
  views     Int?
  likes     Int?
  replies   Int?
  reposts   Int?
  quotes    Int?
  clicks    Int?     // Link clicks if any
  createdAt DateTime @default(now())

  // No Prisma relation to Post (postId is threadsPostId, not local PK)
  account   Account  @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@index([postId])
  @@index([accountId, date])
}

// ─────────────────────────
// LLM Generation Logs
// ─────────────────────────

model LLMGenerationLog {
  id          String   @id @default(cuid())
  userId      String
  prompt      String   @db.Text
  generatedText String @db.Text
  model       String   // e.g., "gpt-4o", "claude-3"
  tokensIn    Int?
  tokensOut   Int?
  durationMs  Int?
  tone        String?
  topic       String?
  source      String?  // "composer", "bulk-generator", etc.
  createdAt   DateTime @default(now())

  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([createdAt])
}

// ─────────────────────────
// Webhooks
// ─────────────────────────

model WebhookEvent {
  id          String   @id @default(cuid())
  userId      String
  accountId   String
  eventType   String   // "reply", "mention", "follow", "status_update"
  body        Json     // Raw webhook payload
  processed   Boolean  @default(false)
  processedAt DateTime?
  createdAt   DateTime @default(now())

  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  account     Account  @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@index([accountId, processed])
  @@index([createdAt])
}
```

### Database Design Decisions

| Decision | Rationale |
|----------|-----------|
| **`@db.VarChar(500)` on Post.text** | Threads hard limit is 500 characters — enforce at DB level |
| **OAuth tokens encrypted at rest** | AES-256 encryption via NestJS interceptor. Tokens are Meta session credentials |
| **AnalyticsSnapshot per day per account** | Historical trend data. Avoids hitting Meta rate limits for past data |
| **PostAnalytics separate from Snapshot** | Per-post metrics are fetched individually; different update cadence |
| **LLMGenerationLog** | Audit trail for AI usage, cost tracking, debugging |
| **`citext` extension** | Case-insensitive text comparison for usernames |
| **Soft cascade deletes** | Cascade on User delete removes all related data as expected |
| **`pgcrypto` for encryption** | Database-level encryption functions for token fields |

---

## 4. API Design (REST Endpoints)

### Base URL

| Environment | URL |
|-------------|-----|
| Development | `http://localhost:4000/api/v1` |
| Production  | `https://api.threadsage.app/v1` |

### Authentication

All endpoints except OAuth callback require a Bearer token (NextAuth.js session JWT).

```
Authorization: Bearer <session_token>
```

### Endpoint Reference

#### Auth (`/api/v1/auth`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/auth/threads` | Initiate Meta OAuth flow | Session |
| `GET` | `/auth/threads/callback` | OAuth callback handler | None |
| `POST` | `/auth/threads/disconnect` | Disconnect Threads account | Session |
| `GET` | `/auth/session` | Get current session + linked accounts | Session |

#### Accounts (`/api/v1/accounts`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/accounts` | List connected Threads accounts | Session |
| `GET` | `/accounts/:id` | Get account details + basic stats | Session |
| `DELETE` | `/accounts/:id` | Disconnect account | Session |
| `PATCH` | `/accounts/:id` | Update account label/preferences | Session |

#### Posts (`/api/v1/posts`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/posts` | List posts (paginated, filterable by status/account) | Session |
| `GET` | `/posts/:id` | Get post details | Session |
| `POST` | `/posts` | Create draft post | Session |
| `PATCH` | `/posts/:id` | Update post text/media | Session |
| `DELETE` | `/posts/:id` | Delete draft / unscheduled post | Session |
| `POST` | `/posts/:id/publish` | Publish immediately to Threads | Session |
| `POST` | `/posts/:id/schedule` | Schedule post for later | Session |

#### Schedule (`/api/v1/schedule`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/schedule` | List scheduled posts (calendar range) | Session |
| `GET` | `/schedule/:id` | Get scheduled post details | Session |
| `PATCH` | `/schedule/:id` | Reschedule | Session |
| `DELETE` | `/schedule/:id` | Cancel scheduled post | Session |
| `POST` | `/schedule/:id/publish-now` | Move scheduled post to immediate publish | Session |

#### Analytics (`/api/v1/analytics`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/analytics/overview` | Dashboard overview metrics | Session |
| `GET` | `/analytics/posts` | Per-post analytics (paginated) | Session |
| `GET` | `/analytics/posts/:threadsPostId` | Single post analytics | Session |
| `GET` | `/analytics/export/csv` | Export analytics as CSV | Session |
| `GET` | `/analytics/export/pdf` | (v2) Export analytics as PDF | Session |

#### Media (`/api/v1/media`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `GET` | `/media` | List media library (paginated) | Session |
| `POST` | `/media/upload` | Upload media file (multipart) | Session |
| `GET` | `/media/:id` | Get media details | Session |
| `DELETE` | `/media/:id` | Delete media from library | Session |
| `POST` | `/media/bulk-delete` | Delete multiple media items | Session |

#### LLM (`/api/v1/llm`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `POST` | `/llm/generate` | Generate post draft from topic/tone | Session |
| `POST` | `/llm/rewrite` | Rewrite existing text in different tone | Session |
| `POST` | `/llm/suggest-hashtags` | (v2) Suggest hashtags | Session |
| `GET` | `/llm/templates` | List prompt templates | Session |

#### Webhooks (`/api/v1/webhooks`)

| Method | Path | Description | Auth |
|--------|------|-------------|------|
| `POST` | `/webhooks/threads` | Receive Threads webhook events | Meta Signature |
| `GET` | `/webhooks/threads` | Webhook verification challenge | Meta Challenge |
| `GET` | `/webhooks/events` | List recent webhook events | Session |

### Pagination Convention

All list endpoints accept:

```
?page=1&limit=20&sortBy=createdAt&sortOrder=desc
```

Response format:

```json
{
  "data": [...],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 150,
    "totalPages": 8
  }
}
```

### Standard Response Envelope

```json
// Success
{
  "success": true,
  "data": { ... },
  "meta": { ... }  // optional, for pagination
}

// Error
{
  "success": false,
  "error": {
    "code": "RATE_LIMIT_EXCEEDED",
    "message": "Threads API rate limit reached. Retry after 60 seconds.",
    "details": { "retryAfter": 60 }
  }
}
```
---

## 5. Auth Flow — Meta OAuth 2.0 + Session Management

### Architecture Decisions

| Decision | Choice | Why |
|----------|--------|-----|
| **Auth Framework** | NextAuth.js v5 (Auth.js) | Native Next.js integration, built-in JWT + DB session support |
| **Session Storage** | JWT (stateless) + Redis cache | No DB lookup on every request; Redis for OAuth state |
| **Token Encryption** | AES-256-GCM via NestJS `@nest/crypto` | Meta access tokens = full account access; encrypt at rest |
| **OAuth State** | Redis `SETEX` with 5 min TTL | Prevents CSRF, auto-cleanup |

### OAuth Flow Diagram

```
User                    Next.js (web)           NestJS (api)             Meta Threads
 │                          │                       │                        │
 │  Click "Connect          │                       │                        │
 │  Threads"                │                       │                        │
 │ ──────────────────────►  │                       │                        │
 │                          │  Generate state +     │                        │
 │                          │  store in Redis       │                        │
 │                          │  (state: sessionId)   │                        │
 │                          │                       │                        │
 │                          │  Redirect to Meta     │                        │
 │                          │ ──────────────────────────────────────────────► │
 │                          │                       │                        │
 │  Meta Login Screen       │                       │                        │
 │ ◄───────────────────────────────────────────────────────────────────────── │
 │                          │                       │                        │
 │  User authorizes app     │                       │                        │
 │ ──────────────────────────────────────────────────────────────────────────► │
 │                          │                       │                        │
 │                          │  Meta redirects to    │                        │
 │                          │  /auth/callback       │                        │
 │                          │  with ?code=&state=   │                        │
 │  Meta redirects          │                       │                        │
 │ ◄─────────────────────── │                       │                        │
 │                          │                       │                        │
 │                          │  Validate state       │                        │
 │                          │  from Redis           │                        │
 │                          │                       │                        │
 │                          │  POST /auth/threads/  │                        │
 │                          │  exchange (code)      │                        │
 │                          │ ──────────────────►   │                        │
 │                          │                       │                        │
 │                          │                       │  Exchange code for     │
 │                          │                       │  access_token          │
 │                          │                       │ ──────────────────────► │
 │                          │                       │ ◄────────────────────── │
 │                          │                       │                        │
 │                          │                       │  Store encrypted       │
 │                          │                       │  tokens in DB          │
 │                          │                       │                        │
 │                          │  Return session JWT   │                        │
 │                          │ ◄──────────────────   │                        │
 │                          │                       │                        │
 │  Redirect to dashboard   │                       │                        │
 │ ◄─────────────────────── │                       │                        │
 │                          │                       │                        │
 │  Dashboard loads          │                       │                        │
 │  with Threads data       │                       │                        │
```

### OAuth Implementation Details

#### NextAuth.js Configuration (apps/web)

```typescript
// apps/web/src/app/api/auth/[...nextauth]/route.ts
import NextAuth from "next-auth"
import { authConfig } from "@/lib/auth.config"

const handler = NextAuth(authConfig)
export { handler as GET, handler as POST }
```

```typescript
// apps/web/src/lib/auth.config.ts
import { NextAuthConfig } from "next-auth"

export const authConfig: NextAuthConfig = {
  providers: [
    {
      id: "threads",
      name: "Threads",
      type: "oauth",
      authorization: {
        url: "https://threads.net/oauth/authorize",
        params: {
          scope: "threads_basic,threads_content_publish,threads_read_replies,threads_manage_replies,threads_manage_insights,threads_delete",
          response_type: "code",
        },
      },
      token: "https://graph.threads.net/oauth/access_token",
      userinfo: "https://graph.threads.net/v1.0/me?fields=id,username,name,threads_profile_picture_url",
      clientId: process.env.THREADS_CLIENT_ID,
      clientSecret: process.env.THREADS_CLIENT_SECRET,
      profile(profile) {
        return {
          id: profile.id,
          name: profile.name,
          image: profile.threads_profile_picture_url,
          email: null,
        }
      },
    },
  ],
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  callbacks: {
    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token
        token.threadsId = account.providerAccountId
      }
      return token
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken
      session.threadsId = token.threadsId
      return session
    },
  },
}
```

#### Token Encryption (NestJS)

```typescript
// apps/api/src/modules/auth/encryption.service.ts
import { Injectable } from '@nestjs/common'
import * as crypto from 'crypto'

@Injectable()
export class EncryptionService {
  private algorithm = 'aes-256-gcm'
  private key = crypto.scryptSync(
    process.env.ENCRYPTION_KEY!,
    'threadsage-salt',
    32,
  )

  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(16)
    const cipher = crypto.createCipheriv(this.algorithm, this.key, iv)
    let encrypted = cipher.update(plaintext, 'utf8', 'hex')
    encrypted += cipher.final('hex')
    const authTag = cipher.getAuthTag().toString('hex')
    return `${iv.toString('hex')}:${authTag}:${encrypted}`
  }

  decrypt(ciphertext: string): string {
    const [ivHex, authTagHex, encrypted] = ciphertext.split(':')
    const decipher = crypto.createDecipheriv(
      this.algorithm,
      this.key,
      Buffer.from(ivHex, 'hex'),
    )
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'))
    let decrypted = decipher.update(encrypted, 'hex', 'utf8')
    decrypted += decipher.final('utf8')
    return decrypted
  }
}
```

### Session Validation Flow

1. **Next.js middleware** checks JWT on every route
2. **API requests** go through NestJS `AuthGuard` that validates the Bearer token
3. **Token refresh**: If Meta returns 401, NestJS attempts token refresh using `refreshToken` before returning error
4. **Session expiry**: JWT auto-expires; NextAuth handles silent refresh via callback

---

## 6. LLM Integration Pattern

### Architecture

```
┌────────────────────────────────────────────┐
│           LLM Module (NestJS)               │
│                                             │
│  POST /llm/generate                         │
│  ┌──────────────┐    ┌─────────────────┐    │
│  │ Controller     │───►│ LLM Service     │    │
│  │ (validation,   │    │                 │    │
│  │  rate limiting)│    │ • Build prompt  │    │
│  └───────────────┘    │ • Call LLM API  │    │
│                       │ • Parse response│    │
│  ┌──────────────┐    │ • Log to DB     │    │
│  │ Prompt        │    │ • Return drafts │    │
│  │ Templates     │    └──────┬──────────┘    │
│  │ (prompts/)    │           │               │
│  └──────────────┘           │               │
│                             ▼               │
│                    ┌─────────────────┐       │
│                    │  LLM Client     │       │
│                    │  (OpenAI-compat)│       │
│                    │                 │       │
│                    │ • Axios/HTTP    │       │
│                    │ • Retry (3x)    │       │
│                    │ • Timeout 30s   │       │
│                    │ • Token tracking│       │
│                    └─────────────────┘       │
└──────────────────────────────────────────────┘
```

### Environment Variables

```env
LLM_API_KEY=sk-...
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o
LLM_MAX_TOKENS=300
LLM_TEMPERATURE=0.8
```

### LLM Client Implementation

```typescript
// apps/api/src/modules/llm/llm.client.ts
import { Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { AxiosInstance } from 'axios'

interface LLMRequest {
  messages: Array<{ role: 'system' | 'user'; content: string }>
  maxTokens?: number
  temperature?: number
}

interface LLMResponse {
  content: string
  tokensIn: number
  tokensOut: number
  model: string
  durationMs: number
}

@Injectable()
export class LLMClient {
  private client: AxiosInstance
  private model: string

  constructor(private config: ConfigService) {
    this.client = axios.create({
      baseURL: config.get<string>('LLM_BASE_URL'),
      headers: {
        Authorization: `Bearer ${config.get<string>('LLM_API_KEY')}`,
        'Content-Type': 'application/json',
      },
      timeout: 30_000,
    })
    this.model = config.get<string>('LLM_MODEL', 'gpt-4o')
  }

  async generate(request: LLMRequest): Promise<LLMResponse> {
    const start = Date.now()

    const response = await this.client.post('/chat/completions', {
      model: this.model,
      messages: request.messages,
      max_tokens: request.maxTokens ?? 300,
      temperature: request.temperature ?? 0.8,
    })

    return {
      content: response.data.choices[0].message.content,
      tokensIn: response.data.usage.prompt_tokens,
      tokensOut: response.data.usage.completion_tokens,
      model: this.model,
      durationMs: Date.now() - start,
    }
  }
}
```

### Prompt Templates

```typescript
// apps/api/src/modules/llm/prompts/templates.ts
export const PROMPT_TEMPLATES = {
  generatePost: (topic: string, tone: string, length: string) => ({
    system: `You are a social media content strategist specializing in Threads by Meta.
Threads is a text-first conversational platform with a 500-character limit.
Your writing style should be: ${tone}.
Keep posts concise, authentic, and engaging. Use line breaks for readability.`,
    user: `Write a Threads post about "${topic}". Target length: ${length} characters maximum.
Generate exactly 3 variations with a slight angle difference for each.
Separate variations with "---".`,
  }),

  rewrite: (text: string, tone: string) => ({
    system: `You are a copy editor for Threads by Meta.
Rewrite the following text in a "${tone}" tone while keeping the 500-character limit.`,
    user: text,
  }),

  suggestHashtags: (topic: string) => ({
    system: `You are a hashtag strategist. Suggest relevant, trending hashtags for Threads.`,
    user: `Suggest 10 hashtags for a post about: ${topic}`,
  }),
}
```

### Rate Limiting & Caching

| Strategy | Implementation |
|----------|---------------|
| **Per-user rate limit** | 20 LLM calls/hour/user (Redis counter) |
| **Response caching** | Cache identical prompt+settings combos for 1 hour (Redis) |
| **Token budget** | Track monthly token usage per user in DB (LLMGenerationLog) |

---

## 7. Scheduling Architecture (Bull/Redis Queue)

### Queue Design

```
                    ┌───────────────────┐
                    │   Bull Queue       │
                    │   "threads-jobs"   │
                    └────────┬──────────┘
                             │
               ┌─────────────┼─────────────┐
               │             │             │
               ▼             ▼             ▼
      ┌────────────┐ ┌────────────┐ ┌────────────┐
      │ Publisher   │ │ Analytics  │ │ Media      │
      │ Worker      │ │ Worker     │ │ Status     │
      │             │ │            │ │ Worker     │
      │ • Publish   │ │ • Fetch    │ │ • Poll     │
      │   post to   │ │   daily    │ │   media    │
      │   Threads   │ │   insights │ │   status   │
      │ • Handle    │ │ • Update   │ │   every    │
      │   errors    │ │   DB       │ │   1 min x5 │
      │ • Retry 3x  │ │ • Schedule │ │            │
      └─────────────┘ │   next day │ │            │
                      └────────────┘ └────────────┘
```

### Queue Module (NestJS)

```typescript
// apps/api/src/config/queue/queue.module.ts
import { BullModule } from '@nestjs/bullmq'

@Module({
  imports: [
    BullModule.forRoot({
      connection: {
        host: process.env.REDIS_HOST,
        port: parseInt(process.env.REDIS_PORT!, 6379),
      },
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: 100,    // Keep last 100 completed
        removeOnFail: 50,         // Keep last 50 failed
      },
    }),
    BullModule.registerQueue(
      { name: 'post-publish' },
      { name: 'analytics-fetch' },
      { name: 'media-status' },
    ),
  ],
})
export class QueueModule {}
```

### Scheduling Flow

```
User sets schedule
       │
       ▼
POST /posts/:id/schedule { scheduledAt: "2026-08-02T10:00:00Z" }
       │
       ▼
ScheduleService.create()
       │
       ├── Update Post status → SCHEDULED
       │
       ├── Create ScheduledPost record in DB
       │
       └── Bull Queue: add job to "post-publish" queue
               with delay = scheduledAt - now
               jobId = `publish-${postId}`
       │
       ▼
Bull stores job in Redis
       │
       ▼
When delay elapses → Publisher Worker picks up job
       │
       ▼
PublisherWorker.process()
       │
       ├── Decrypt access token
       ├── POST /{threads-user-id}/threads (create container)
       ├── If media: wait + poll media status
       ├── POST /{threads-user-id}/threads_publish (publish)
       ├── Update Post: status → PUBLISHED, threadsPostId, permalink
       ├── Update ScheduledPost: status → COMPLETED
       └── On failure: status → FAILED, save errorMessage, retry 3x
```

### Worker Implementation

```typescript
// apps/api/src/workers/publisher.worker.ts
import { Processor, WorkerHost } from '@nestjs/bullmq'
import { Job } from 'bullmq'

@Processor('post-publish')
export class PublisherWorker extends WorkerHost {
  constructor(
    private threadsService: ThreadsService,
    private postsService: PostsService,
    private encryptionService: EncryptionService,
  ) {
    super()
  }

  async process(job: Job<any>): Promise<void> {
    const { postId, accountId } = job.data

    // 1. Get post + account with encrypted token
    const post = await this.postsService.findById(postId)
    const account = await this.accountsService.findById(accountId)

    // 2. Decrypt access token
    const accessToken = this.encryptionService.decrypt(account.accessToken)

    // 3. Create media container (if media attached)
    let mediaContainerId: string | null = null
    if (post.mediaUrls.length > 0) {
      mediaContainerId = await this.threadsService.createMediaContainer({
        userId: account.providerAccountId,
        accessToken,
        mediaUrl: post.mediaUrls[0], // Threads: 1 media per post for now
        mediaType: this.getMediaType(post.mediaUrls[0]),
      })
    }

    // 4. Create text container or single-step publish
    const containerId = await this.threadsService.createTextContainer({
      userId: account.providerAccountId,
      accessToken,
      text: post.text,
      mediaContainerId,
    })

    // 5. Publish
    const published = await this.threadsService.publishContainer({
      userId: account.providerAccountId,
      accessToken,
      containerId,
    })

    // 6. Update DB
    await this.postsService.markPublished(postId, {
      threadsPostId: published.id,
      permalink: published.permalink,
    })
  }
}
```

### Job Types Summary

| Queue | Job Type | Trigger | Description |
|-------|----------|---------|-------------|
| `post-publish` | `publish-${postId}` | Schedule or manual | Publish post to Threads at scheduled time |
| `analytics-fetch` | `analytics:daily` | Cron (daily) | Fetch daily account analytics |
| `analytics-fetch` | `analytics:post:${postId}` | After publish | Fetch initial post analytics |
| `media-status` | `media:check:${containerId}` | After upload | Poll Threads media processing status |
---

## 8. File / Media Upload Strategy

### Why S3-compatible Storage?

Threads API **requires public URLs** for media attachments. S3-compatible storage (AWS S3 / Cloudflare R2 / MinIO) provides:

- Public URL per file
- Scalable storage
- CDN integration
- No server disk management

### Upload Flow

```
User selects file in browser
       │
       ▼
Next.js (apps/web) — Client
       │
       ├── Validate: file type (jpg/png/gif/mp4), size ≤ 100MB
       │
       └── POST /api/v1/media/upload (multipart/form-data)
               │
               ▼
NestJS (apps/api) — MediaController
       │
       ├── Validate MIME type & size again (server-side)
       │
       ├── Generate unique filename:
       │     {userId}/{uuid}-{originalName}
       │
       ├── Upload to S3 bucket
       │     PUT /{bucket}/media/{userId}/{uuid}-{filename}
       │
       ├── Create thumbnail (if image) via Sharp
       │     Upload thumbnail to S3:
       │     /media/{userId}/thumbnails/{uuid}-{filename}
       │
       ├── Create Media record in DB
       │
       └── Return media object { id, url, thumbnailUrl, ... }
               │
               ▼
Frontend displays uploaded media
```

> **As-built (MVP UI):** Halaman `/media` (library) dan `/content` (composer) adalah dua jalur terpisah. Composer upload file lokal → `POST /posts` dengan `mediaUrls[]`. Library mengelola asset di `Media` + S3. Backend `PostsService.create` sudah support `mediaIds[]` → resolve `mediaUrls` + buat `PostMedia`, tapi frontend belum menggunakannya. PRD US-11 "pick media from library or upload new media directly in the composer" belum terimplementasi penuh di UI.

### Storage Configuration

```typescript
// apps/api/src/config/storage/storage.config.ts
import { S3Client } from '@aws-sdk/client-s3'

export const storageConfig = () => ({
  s3: {
    region: process.env.S3_REGION || 'auto',
    endpoint: process.env.S3_ENDPOINT,         // MinIO: http://localhost:9000
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY!,
      secretAccessKey: process.env.S3_SECRET_KEY!,
    },
    bucket: process.env.S3_BUCKET || 'threadsage-media',
    publicUrl: process.env.S3_PUBLIC_URL,      // CDN URL: https://media.threadsage.app
  },
})
```

### Accepted File Types

| Type | MIME | Max Size | Thumbnail |
|------|------|----------|-----------|
| JPEG | `image/jpeg` | 100MB | ✅ (768px width) |
| PNG | `image/png` | 100MB | ✅ |
| GIF | `image/gif` | 100MB | ❌ (serve original) |
| MP4 | `video/mp4` | 100MB | ❌ (poster frame optional v2) |

### Threads Media Attachment Process

Since Threads API fetches media asynchronously:

1. Upload file to S3 → get public URL
2. Post to Threads with `media_type=IMAGE|VIDEO` and `media_url=<public_s3_url>`
3. Threads processes media asynchronously
4. **Poll** `GET /{media-container-id}?fields=status` every 1 minute, up to 5 minutes
5. If `status = FINISHED` → proceed to publish
6. If `status = ERROR` or timeout → fail with error message

---

## 9. Error Handling & Rate Limiting Strategy

### Layered Error Handling

```
┌─────────────────────────────────────────────────────────────┐
│                     Exception Layer                          │
│                                                             │
│  ┌─────────────────┐  ┌──────────────────┐  ┌───────────┐  │
│  │ Global Exception │──│ Business          │──│ Validation│  │
│  │ Filter          │  │ Exception         │  │ Pipe      │  │
│  │ (HttpException)  │  │ (Conflict,        │  │ (class-   │  │
│  │                 │  │  NotFound, etc)    │  │ validator)│  │
│  └────────┬────────┘  └───────────────────┘  └───────────┘  │
│           │                                                  │
│           ▼                                                  │
│  ┌─────────────────┐                                         │
│  │ Logging          │                                         │
│  │ Interceptor      │                                         │
│  │ (structured      │                                         │
│  │  logs to stdout) │                                         │
│  └──────────────────┘                                         │
└──────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                     External API Layer                        │
│                                                             │
│  ThreadsService calls Meta Threads API                       │
│       │                                                      │
│       ├── 200 OK → Parse response, return data               │
│       ├── 401 Unauthorized → Attempt token refresh           │
│       │   └── Refresh fails → Throw AccountDisconnectedError │
│       ├── 403 Forbidden → Insufficient permissions           │
│       ├── 429 Rate Limited → Wait + retry (exponential)      │
│       └── 5xx Server Error → Retry 3x (exponential backoff)  │
│                                                              │
└──────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                     Queue / Worker Layer                      │
│                                                             │
│  Bull built-in retry: attempts=3, backoff=exponential        │
│  Dead letter queue (DLQ) after 3 failed attempts             │
│  Notification to user in dashboard UI                        │
└──────────────────────────────────────────────────────────────┘
```

### Exception Classes

```typescript
// apps/api/src/common/filters/global-exception.filter.ts
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse<Response>()

    let status = 500
    let code = 'INTERNAL_ERROR'
    let message = 'An unexpected error occurred'

    if (exception instanceof HttpException) {
      status = exception.getStatus()
      const res = exception.getResponse()
      code = this.mapStatusToCode(status)
      message = typeof res === 'string' ? res : (res as any).message
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      status = 400
      code = 'DATABASE_ERROR'
      message = this.handlePrismaError(exception)
    }

    response.status(status).json({
      success: false,
      error: { code, message },
    })
  }

  private mapStatusToCode(status: number): string {
    const map: Record<number, string> = {
      400: 'VALIDATION_ERROR',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      409: 'CONFLICT',
      429: 'RATE_LIMIT_EXCEEDED',
    }
    return map[status] || 'INTERNAL_ERROR'
  }
}
```

### Rate Limiting Strategy

| Layer | Limit | Mechanism | Response |
|-------|-------|-----------|----------|
| **Global API** | 100 req/min/IP | `@nestjs/throttler` (express-rate-limit) | 429 + `Retry-After` header |
| **Auth endpoints** | 10 req/min/IP | Separate throttler group | 429 |
| **LLM generation** | 20 req/hr/user | Redis counter (`INCR + EXPIRE`) | 429 |
| **Threads API** | 4,800 impressions-based | Track via `GET /{user-id}/threads_publishing_limit` + local counter | Queue delay |
| **File upload** | 50 MB/min/user | Multer limits + Redis counter | 413 or 429 |
| **Media library** | 500 files/user | DB count check before upload | 409 |

### Threads API Rate Limit Handling

```typescript
// apps/api/src/modules/threads/threads.client.ts
async publishContainer(params: PublishParams): Promise<PublishedPost> {
  // 1. Check publishing limit first
  const limit = await this.getPublishingLimit(params.userId, params.accessToken)
  if (limit.remaining === 0) {
    const retryAfter = Math.ceil(
      (new Date(limit.resetTime).getTime() - Date.now()) / 1000,
    )
    throw new RateLimitError({
      retryAfter: Math.max(retryAfter, 60),
      message: `Threads publishing limit reached. Reset at ${limit.resetTime}`,
    })
  }

  // 2. Make the API call
  try {
    return await this.request('POST', `/${params.userId}/threads_publish`, {
      access_token: params.accessToken,
      creation_id: params.containerId,
    })
  } catch (error) {
    if (error.response?.status === 429) {
      // Meta rate limited — parse retry-after
      const retryAfter = parseInt(
        error.response.headers['retry-after'] || '60',
        10,
      )
      throw new RateLimitError({ retryAfter })
    }
    throw error
  }
}
```

### Error Code Catalog

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `VALIDATION_ERROR` | 400 | Invalid request body/params |
| `UNAUTHORIZED` | 401 | Missing/invalid session |
| `TOKEN_EXPIRED` | 401 | Meta token expired, needs reconnect |
| `FORBIDDEN` | 403 | Insufficient permissions |
| `NOT_FOUND` | 404 | Resource not found |
| `ACCOUNT_DISCONNECTED` | 409 | Meta account disconnected |
| `RATE_LIMIT_EXCEEDED` | 429 | Rate limit hit (includes retryAfter) |
| `MEDIA_TOO_LARGE` | 413 | File exceeds 100MB |
| `STORAGE_LIMIT` | 409 | Media library storage full |
| `CONTENT_TOO_LONG` | 400 | Exceeds 500 char limit |
| `THREADS_API_ERROR` | 502 | Meta API returned error |
| `LLM_UNAVAILABLE` | 503 | LLM API is down |

---

## 10. Deployment Architecture

### Docker Services

```yaml
# docker/docker-compose.yml
version: '3.8'

services:
  # ── Database ──
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: threadsage
      POSTGRES_USER: threadsage
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
    ports:
      - "5432:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U threadsage"]
      interval: 5s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    volumes:
      - redisdata:/data
    command: redis-server --appendonly yes

  # ── Storage (dev) ──
  minio:
    image: minio/minio
    environment:
      MINIO_ROOT_USER: ${S3_ACCESS_KEY}
      MINIO_ROOT_PASSWORD: ${S3_SECRET_KEY}
    command: server /data --console-address ":9001"
    volumes:
      - miniodata:/data
    ports:
      - "9000:9000"   # S3 API
      - "9001:9001"   # Console

  # ── Application ──
  api:
    build:
      context: ..
      dockerfile: docker/Dockerfile.api
    environment:
      DATABASE_URL: postgresql://threadsage:${DB_PASSWORD}@postgres:5432/threadsage
      REDIS_HOST: redis
      REDIS_PORT: 6379
      S3_ENDPOINT: http://minio:9000
      S3_ACCESS_KEY: ${S3_ACCESS_KEY}
      S3_SECRET_KEY: ${S3_SECRET_KEY}
      S3_BUCKET: threadsage-media
      S3_PUBLIC_URL: ${S3_PUBLIC_URL}
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started
      minio:
        condition: service_started
    ports:
      - "4000:4000"

  worker:
    build:
      context: ..
      dockerfile: docker/Dockerfile.worker
    environment:
      DATABASE_URL: postgresql://threadsage:${DB_PASSWORD}@postgres:5432/threadsage
      REDIS_HOST: redis
      REDIS_PORT: 6379
      # Same env vars as api
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_started

  web:
    build:
      context: ..
      dockerfile: docker/Dockerfile.web
    environment:
      NEXT_PUBLIC_API_URL: http://api:4000/api/v1
      NEXTAUTH_URL: ${NEXTAUTH_URL}
      NEXTAUTH_SECRET: ${NEXTAUTH_SECRET}
    depends_on:
      - api
    ports:
      - "3000:3000"

volumes:
  pgdata:
  redisdata:
  miniodata:
```

### Dockerfiles

```dockerfile
# docker/Dockerfile.api
FROM node:22-alpine AS builder
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/ packages/
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @threadsage/api build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/apps/api/dist ./dist
COPY --from=builder /app/apps/api/prisma ./prisma
COPY --from=builder /app/node_modules ./node_modules
RUN npx prisma generate
EXPOSE 4000
CMD ["node", "dist/main"]
```

```dockerfile
# docker/Dockerfile.worker
FROM node:22-alpine AS builder
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/ packages/
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @threadsage/api build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/apps/api/dist ./dist
COPY --from=builder /app/apps/api/prisma ./prisma
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 4000
CMD ["node", "dist/workers/main"]
```

```dockerfile
# docker/Dockerfile.web
FROM node:22-alpine AS builder
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/ packages/
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @threadsage/web build

FROM node:22-alpine
WORKDIR /app
COPY --from=builder /app/apps/web/.next ./.next
COPY --from=builder /app/apps/web/public ./public
COPY --from=builder /app/apps/web/package.json ./
COPY --from=builder /app/node_modules ./node_modules
EXPOSE 3000
CMD ["pnpm", "--filter", "@threadsage/web", "start"]
```

### Infrastructure Requirements (Production)

| Service | Spec | Notes |
|---------|------|-------|
| **PostgreSQL** | 2 vCPU, 4GB RAM, 50GB SSD | Managed RDS / DO Managed DB |
| **Redis** | 1 vCPU, 2GB RAM | Upstash / ElastiCache / DO Managed Redis |
| **API + Worker** | 2 vCPU, 4GB RAM per instance | 2 instances min for HA |
| **Web (Next.js)** | 1 vCPU, 2GB RAM per instance | 2 instances min, CDN for static assets |
| **S3 Storage** | 100GB initial | Scales with usage |
| **CDN** | Cloudflare / CloudFront | Cache static assets, media thumbnails |

### CI/CD Pipeline (GitHub Actions)

```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter @threadsage/api lint
      - run: pnpm --filter @threadsage/web lint

  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_DB: threadsage_test
          POSTGRES_USER: threadsage
          POSTGRES_PASSWORD: testpass
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
      redis:
        image: redis:7-alpine
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter @threadsage/api test:e2e
        env:
          DATABASE_URL: postgresql://threadsage:testpass@localhost:5432/threadsage_test
          REDIS_HOST: localhost
          REDIS_PORT: 6379

  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
```

---

## Appendices

### A. Environment Variables Reference

```env
# ── Database ──
DATABASE_URL=postgresql://user:pass@localhost:5432/threadsage

# ── Redis ──
REDIS_HOST=localhost
REDIS_PORT=6379

# ── Auth / Encryption ──
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your-nextauth-secret
ENCRYPTION_KEY=your-256-bit-encryption-key

# ── Meta Threads OAuth ──
THREADS_CLIENT_ID=your-meta-app-id
THREADS_CLIENT_SECRET=your-meta-app-secret

# ── LLM ──
LLM_API_KEY=sk-...
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o
LLM_MAX_TOKENS=300
LLM_TEMPERATURE=0.8

# ── S3 / Storage ──
S3_REGION=auto
S3_ENDPOINT=http://localhost:9000
S3_ACCESS_KEY=minioadmin
S3_SECRET_KEY=minioadmin
S3_BUCKET=threadsage-media
S3_PUBLIC_URL=http://localhost:9000/threadsage-media

# ── App ──
NODE_ENV=development
PORT=4000
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
```

### B. MVP Implementation Sequence

| Phase | Duration | What | Who |
|-------|----------|------|-----|
| **P1: Foundation** | Week 1-2 | Monorepo setup, Prisma schema, Docker, basic auth | Wekudara (BE) |
| **P2: Auth** | Week 2-3 | Meta OAuth flow, NextAuth config, session management | Wekudara + Arjuna |
| **P3: Content** | Week 3-5 | Post CRUD, Content Composer UI, Media Library API+UI | Wekudara + Arjuna |
| **P4: Publish** | Week 5-7 | Threads API integration, manual posting, status polling | Wekudara |
| **P5: Schedule** | Week 7-9 | Bull queue, scheduler, calendar UI, publish worker | Wekudara + Arjuna |
| **P6: LLM** | Week 9-10 | LLM client, prompt templates, generate UI | Wekudara + Arjuna |
| **P7: Analytics** | Week 10-12 | Dashboard, analytics fetch worker, per-post metrics, CSV export | Wekudara + Arjuna |
| **P8: Polish** | Week 12-14 | Webhooks, reply management, error handling, rate limiting | Full team |

---

*End of Architecture Document — ThreadSage v1.0 MVP*

> **Next Steps:**
> 1. Review & approve architecture decisions with Irfan
> 2. Handoff to Wekudara for backend implementation
> 3. Handoff to Arjuna for frontend implementation
> 4. Set up CI/CD pipeline with Bima
> 5. Begin Phase 1: Foundation (Week 1-2)
