# Product Requirements Document (PRD)
## Social Media Manager for Threads by Meta

| **Field** | **Detail** |
|-----------|------------|
| **Product Name** | ThreadSage |
| **Status** | Draft v1.0 |
| **Date** | 2026-08-01 |
| **Author** | Semar (Product Architect) |
| **Visionary Orchestrator** | Bowo |
| **End User** | Irfan |
| **Target Platform** | Threads by Meta |

---

## 1. Executive Summary

ThreadSage is a SaaS platform purpose-built for managing **Threads by Meta** accounts. It empowers businesses, creators, and agencies to:

- 📊 **Track performance** via a unified analytics dashboard
- 🤖 **Generate content** with LLM-powered auto-generation
- 📅 **Schedule & auto-post** content to Threads
- 🖼️ **Manage media assets** in a central library
- 📤 **Export insights** as PDF/CSV reports

The product targets the growing Threads ecosystem — over 300M+ monthly active users as of 2026 — where native management tools are limited and third-party tools are still emerging.

---

## 2. Features List — MVP vs v2

### MVP (Phase 1 — Core Functionality)

| # | Feature | Description | Priority |
|---|---------|-------------|----------|
| F1 | **Email/Password Authentication** | Register/login with email + password (NextAuth Credentials + Nest JWT) | P0 |
| F2 | **Account Switching** | Manage multiple Threads accounts from one dashboard | P0 |
| F3 | **Dashboard Overview** | At-a-glance metrics: followers, impressions, engagement rate | P0 |
| F4 | **Post Analytics** | Per-post metrics: views, likes, replies, reposts, quotes, clicks | P0 |
| F5 | **Content Composer** | Rich text editor to create Threads posts (text, images, video) | P0 |
| F6 | **Manual Posting** | Publish posts directly to Threads | P0 |
| F7 | **Basic Scheduling** | Schedule posts for future publish time | P0 |
| F8 | **Scheduled Post Queue** | View/edit/delete queued posts in a calendar view | P0 |
| F9 | **Media Library** | Upload & store images/videos; reusable across posts | P0 |
| F10 | **LLM Content Generation** | AI-powered post drafts based on topic, tone, and length | P0 |
| F11 | **Insights Export (CSV)** | Export post & account metrics as CSV | P1 |
| F12 | **Reply Management** | View & reply to Threads replies from dashboard | P1 |
| F13 | **Webhook Sync** | Real-time updates via Threads webhooks (replies, mentions) | P1 |

### Phase 2 (v2 — Growth Features)

| # | Feature | Description | Priority |
|---|---------|-------------|----------|
| F14 | **Auto-Scheduling (Smart Timing)** | AI suggests optimal posting times based on audience activity | P2 |
| F15 | **Bulk Content Generator** | Generate N variations of a post for A/B testing | P2 |
| F16 | **Content Calendar** | Drag-and-drop calendar with month/week/day views | P2 |
| F17 | **Hashtag & Keyword Suggestion** | LLM-powered hashtag & keyword recommendations | P2 |
| F18 | **Competitor Monitoring** | Track competitor Threads accounts' metrics | P2 |
| F19 | **Team Collaboration** | Multi-user roles: Admin, Editor, Viewer | P2 |
| F20 | **Insights Export (PDF)** | White-labeled PDF reports with charts | P2 |
| F21 | **Approval Workflow** | Draft → Review → Approve → Publish pipeline | P2 |
| F22 | **Carousel & Poll Posts** | Support for multi-image carousels and polls | P2 |
| F23 | **Cross-Platform Posting** | (Future) Expand to Instagram, X, LinkedIn | P3 |

---

## 3. User Stories

### Onboarding & Authentication

**US-01:** As a **user**, I want to log in with email and password, then connect my Threads account(s) via OAuth 2.0 from Settings, so I can manage multiple accounts from one dashboard.

**US-02:** As a **user**, I want to connect multiple Threads accounts (up to soft cap of 20 for dev) so I can manage my brand's accounts and my personal account from one dashboard.

**US-03:** As a **user**, I want to see which permissions my app is requesting so I can make an informed decision before authorizing.

### Dashboard & Analytics

**US-04:** As a **user**, I want a dashboard overview showing follower count, total impressions, engagement rate, and post count for the last 7/30 days.

**US-05:** As a **user**, I want to click on any metric to drill down into detailed data.

**US-06:** As a **user**, I want to see a timeline of my recent posts with their performance metrics.

**US-07:** As a **user**, I want to filter analytics by date range (7d, 30d, 90d, custom).

### Content Creation

**US-08:** As a **user**, I want to compose a Threads post with text, images, and videos in a WYSIWYG editor.

**US-09:** As a **user**, I want to tell the AI "write a post about [topic] in [tone]" and get 3 draft options.

**US-10:** As a **user**, I want to edit the AI-generated draft before posting.

**US-11:** As a **user**, I want to pick media from my library or upload new media directly in the composer.

### Scheduling & Publishing

**US-12:** As a **user**, I want to schedule a post for a specific date and time.

**US-13:** As a **user**, I want to see all my scheduled posts in a calendar view.

**US-14:** As a **user**, I want to edit or delete a scheduled post before it goes live.

**US-15:** As a **user**, I want to post immediately with one click.

### Media Library

**US-16:** As a **user**, I want to upload images (JPG, PNG, GIF) and videos (MP4) up to 100MB.

**US-17:** As a **user**, I want to browse, search, and filter my media assets.

**US-18:** As a **user**, I want to delete unused media to free up storage.

### Export & Reports

**US-19:** As a **user**, I want to export my analytics data as CSV for further analysis.

**US-20:** As a **user** (v2), I want to generate a PDF report with charts for my client/boss.
---

## 4. Data Models

### Entity-Relationship Diagram (Textual)

```
Users ──1:N──> Accounts ──1:N──> Posts
  │                                │
  │                                ├──< MediaAttachments
  │                                ├──< PostMetrics (time-series)
  │                                └──< Replies
  │
  ├──1:N──> MediaAssets
  ├──1:N──> ScheduledPosts
  ├──1:N──> GeneratedDrafts
  └──1:1──> UserPreferences
```

### Core Entities

#### `User`

| Field | Type | Description |
|-------|------|-------------|
| id | UUID (PK) | Primary key |
| email | String? | Optional email (if we add email auth later) |
| name | String | Display name |
| avatar_url | String? | Profile picture URL |
| created_at | DateTime | |
| updated_at | DateTime | |

#### `Account` (Threads-connected account)

| Field | Type | Description |
|-------|------|-------------|
| id | UUID (PK) | Primary key |
| user_id | UUID (FK → User) | Owner |
| threads_user_id | String | Threads user ID (from Meta) |
| threads_username | String | @username on Threads |
| threads_name | String | Display name |
| threads_profile_pic | String? | Profile pic URL |
| access_token | String (encrypted) | OAuth access token |
| token_expires_at | DateTime | Token expiry |
| refresh_token | String (encrypted)? | For token refresh |
| is_active | Boolean | Whether account is connected |
| last_synced_at | DateTime | Last data sync |
| created_at | DateTime | |
| updated_at | DateTime | |

#### `Post`

| Field | Type | Description |
|-------|------|-------------|
| id | UUID (PK) | |
| account_id | UUID (FK → Account) | Published from which account |
| threads_media_id | String? | Threads API media ID (after publish) |
| threads_permalink | String? | URL to the post on Threads |
| content | Text | Post text content |
| content_type | Enum | TEXT, IMAGE, VIDEO, CAROUSEL, POLL |
| status | Enum | DRAFT, SCHEDULED, PUBLISHED, FAILED |
| scheduled_at | DateTime? | When to publish |
| published_at | DateTime? | Actual publish time |
| is_deleted_from_threads | Boolean | Soft-delete tracking |
| error_message | String? | Error if publish failed |
| created_at | DateTime | |
| updated_at | DateTime | |

#### `PostMetric` (time-series)

| Field | Type | Description |
|-------|------|-------------|
| id | UUID (PK) | |
| post_id | UUID (FK → Post) | |
| views | Int | |
| likes | Int | |
| replies | Int | |
| reposts | Int | |
| quotes | Int | |
| clicks | Int | Link clicks |
| recorded_at | DateTime | Snapshot timestamp |

#### `MediaAsset`

| Field | Type | Description |
|-------|------|-------------|
| id | UUID (PK) | |
| user_id | UUID (FK → User) | |
| filename | String | Original filename |
| mime_type | String | image/jpeg, video/mp4, etc. |
| size_bytes | Int | |
| storage_path | String | S3/local path |
| thumbnail_path | String? | Thumbnail for preview |
| alt_text | String? | Accessibility |
| width | Int? | |
| height | Int? | |
| duration | Float? | Video duration (seconds) |
| created_at | DateTime | |

#### `ScheduledPost` (extends Post with scheduling)

Already covered by `Post` with `status = SCHEDULED` and `scheduled_at`.

#### `GeneratedDraft`

| Field | Type | Description |
|-------|------|-------------|
| id | UUID (PK) | |
| user_id | UUID (FK → User) | |
| account_id | UUID (FK → Account)? | Target account for context |
| prompt | Text | Original user prompt |
| generated_content | Text | LLM output |
| tone | String | casual, professional, witty, etc. |
| length | String | short, medium, long |
| source_model | String | e.g., gpt-4o |
| was_used | Boolean | Whether draft was posted |
| created_at | DateTime | |

#### `UserPreference`

| Field | Type | Description |
|-------|------|-------------|
| id | UUID (PK) | |
| user_id | UUID (FK → User, unique) | |
| default_tone | String? | |
| default_post_length | String? | |
| timezone | String | IANA timezone |
| theme | Enum | LIGHT, DARK, SYSTEM |
| created_at | DateTime | |
| updated_at | DateTime | |

---

## 5. API Endpoints (High-Level)

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/auth/threads/authorize` | Redirect user to Meta OAuth |
| GET | `/api/auth/threads/callback` | OAuth callback handler |
| POST | `/api/auth/refresh` | Refresh access token |
| DELETE | `/api/auth/disconnect/:accountId` | Disconnect a Threads account |

### Dashboard & Analytics

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/accounts` | List connected accounts |
| GET | `/api/accounts/:accountId/overview` | Dashboard summary metrics |
| GET | `/api/accounts/:accountId/posts` | List posts (paginated, filterable) |
| GET | `/api/accounts/:accountId/posts/:postId/metrics` | Single post metrics (time-series) |
| GET | `/api/accounts/:accountId/insights` | Aggregated insights (followers, impressions, engagement) |

### Content

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/content/generate` | Generate post draft via LLM |
| POST | `/api/content/posts` | Create a new post (draft/scheduled/publish) |
| GET | `/api/content/posts/:postId` | Get post details |
| PATCH | `/api/content/posts/:postId` | Update draft/scheduled post |
| DELETE | `/api/content/posts/:postId` | Delete draft/scheduled post |
| POST | `/api/content/posts/:postId/publish` | Publish immediately |
| POST | `/api/content/posts/:postId/schedule` | Set/change scheduled time |

### Media Library

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/media/upload` | Upload a media file |
| GET | `/api/media` | List user's media (paginated, searchable) |
| GET | `/api/media/:mediaId` | Get media details |
| DELETE | `/api/media/:mediaId` | Delete media |

### Replies

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/accounts/:accountId/replies` | List replies to posts |
| POST | `/api/accounts/:accountId/replies/:replyId/reply` | Reply to a reply |

### Export

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/export/csv` | Export metrics as CSV |
| GET | `/api/export/pdf` | (v2) Export as PDF report |

### Webhooks (incoming from Meta)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/webhooks/threads` | Meta webhook callback |
| GET | `/api/webhooks/threads` | Webhook verification (Meta challenge) |
---

## 6. Authentication Flow — Meta OAuth 2.0

### Overview

ThreadSage uses **Meta OAuth 2.0** to authenticate users via their Threads account. The flow follows the standard authorization code grant.

### Step-by-Step Flow

```
┌──────────┐          ┌──────────────┐          ┌──────────────┐          ┌─────────┐
│  User    │          │  ThreadSage  │          │  Meta Auth   │          │ Threads │
│ (Browser)│          │  (Backend)   │          │  Server      │          │  API    │
└────┬─────┘          └──────┬───────┘          └──────┬───────┘          └────┬────┘
     │                       │                         │                       │
     │ 1. Click "Connect     │                         │                       │
     │    Threads"           │                         │                       │
     │──────────────────────>│                         │                       │
     │                       │                         │                       │
     │ 2. Redirect to Meta   │                         │                       │
     │    OAuth Dialog       │                         │                       │
     │<──────────────────────│                         │                       │
     │                       │                         │                       │
     │ 3. User logs in &     │                         │                       │
     │    approves scopes    │                         │                       │
     │─────────────────────────────────────────────────>│                       │
     │                       │                         │                       │
     │ 4. Authorization Code │                         │                       │
     │<─────────────────────────────────────────────────│                       │
     │                       │                         │                       │
     │ 5. Callback with code │                         │                       │
     │──────────────────────>│                         │                       │
     │                       │                         │                       │
     │ 6. Exchange code for  │                         │                       │
     │    Access Token       │                         │                       │
     │                       │─────────────────────────>│                       │
     │                       │                         │                       │
     │ 7. Return Access      │                         │                       │
     │    Token (+ Long-lived│                         │                       │
     │    Token)             │                         │                       │
     │                       │<─────────────────────────│                       │
     │                       │                         │                       │
     │ 8. Store encrypted    │                         │                       │
     │    token in DB        │                         │                       │
     │                       │                         │                       │
     │ 9. Redirect to        │                         │                       │
     │    Dashboard 🎉       │                         │                       │
     │<──────────────────────│                         │                       │
```

### Required OAuth Scopes

| Scope | Purpose | Required for |
|-------|---------|--------------|
| `threads_basic` | Read basic profile info | All features |
| `threads_content_publish` | Create & publish posts | Content features |
| `threads_read_replies` | Read replies on posts | Reply management |
| `threads_manage_replies` | Reply to threads | Reply management |
| `threads_manage_insights` | Read analytics data | Dashboard & analytics |
| `threads_delete` | Delete posts | Post management |
| `threads_location_tagging` | Tag locations | v2 feature |

### Token Management

1. **Short-lived token** (1-2 hours) → exchanged immediately for long-lived token
2. **Long-lived token** (60 days) → stored encrypted in database
3. **Token refresh**: When 30 days remaining, auto-refresh via backend cron job
4. **Encryption**: Tokens encrypted using AES-256-GCM before storing in PostgreSQL
5. **Revocation**: "Disconnect" button revokes the token and deletes from DB

### Security Considerations

- CSRF token required on OAuth initiation
- State parameter with PKCE for mobile/web
- HTTPS-only for all OAuth redirects
- Validate `state` parameter on callback
- Rate-limit OAuth attempts per IP (5 attempts/minute)

---

## 7. LLM Integration Pattern — Content Generation Pipeline

### Architecture

```
┌─────────┐     POST /api/content/generate     ┌──────────────────┐
│  User   │ ──────────────────────────────────> │  NestJS Service  │
│ (React) │  { prompt, tone, length, account }  │  ContentGenSvc   │
│         │ <────────────────────────────────── └────────┬─────────┘
│         │  { drafts: [draft1, draft2, draft3] }        │
└─────────┘                                              │
                                                          ▼
                                                  ┌──────────────────┐
                                                  │  LLM Provider    │
                                                  │  (OpenAI-compat) │
                                                  │                  │
                                                  │  Env:            │
                                                  │  LLM_API_KEY     │
                                                  │  LLM_BASE_URL    │
                                                  │  LLM_MODEL       │
                                                  └──────────────────┘
```

### Environment Variables

```env
LLM_API_KEY=sk-xxx                   # API key
LLM_BASE_URL=https://api.openai.com/v1  # Base URL (swap for any OpenAI-compatible)
LLM_MODEL=gpt-4o                     # Model name
```

### Prompt Template

```
System: You are a social media content writer for Threads by Meta.
Threads is a text-first conversation platform (500-char limit per post).
Write engaging, platform-native content.

User: Write a Threads post about {topic}.
Tone: {tone} (casual / professional / witty / inspirational / educational)
Length: {length} (short: <100 chars / medium: 200-300 / long: 400-500)
Additional context: {optional_context}

Generate 3 variations. Format as JSON array of strings.
```

### Pipeline Steps

| Step | Description | Error Handling |
|------|-------------|----------------|
| 1. **Validate Input** | Check prompt, tone, length params | Return 400 if invalid |
| 2. **Build Prompt** | Construct system + user prompt with template | — |
| 3. **Call LLM** | POST to LLM_BASE_URL/chat/completions | Retry 2x with exponential backoff |
| 4. **Parse Response** | Extract JSON array of drafts | Fallback: split by newlines |
| 5. **Sanitize** | Strip markdown/unsafe chars | — |
| 6. **Store Draft** | Save to GeneratedDraft table | Log warning, continue |
| 7. **Return** | Return drafts array to frontend | — |

### Rate Limiting & Cost Control

- Max 20 LLM generations per user per hour
- Token usage tracked per user (for billing)
- Model selection: use cheaper model (`gpt-4o-mini`) for drafts, better model for final polish
- Cache common prompts (e.g., "write a promotional post about our product")

---

## 8. UI/UX Requirements — Dashboard Layout

### Layout Structure

```
┌─────────────────────────────────────────────────────────────┐
│  🔵 ThreadSage    [Account Selector ▼]    [⚙️] [👤]       │
├──────────────────┬──────────────────────────────────────────┤
│                  │                                          │
│  📊 Dashboard    │  ┌──────────────────────────────────────┐│
│  📝 Content      │  │  OVERVIEW CARDS                      ││
│  🗓️ Calendar     │  │  ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐││
│  🖼️ Media        │  │  │ Fol- │ │ Impr- │ │ Eng-  │ │ Pos- │││
│  💬 Replies      │  │  │ low- │ │ ess-  │ │ age-  │ │ ts   │││
│  📤 Export       │  │  │ ers  │ │ ions  │ │ ment  │ │ this │││
│                  │  │  │ 12.4K │ │ 89.2K │ │ 3.2%  │ │ mo   │││
│                  │  │  └──────┘ └──────┘ └──────┘ └──────┘││
│                  │  │                                       ││
│                  │  │  ┌──────────────────────────────────┐ ││
│                  │  │  │  ENGAGEMENT TREND (Chart)        │ ││
│                  │  │  │  📈 [7d] [30d] [90d] [Custom]   │ ││
│                  │  │  │  ╱╲    ╱╲                        │ ││
│                  │  │  │ ╱  ╲  ╱  ╲  ╱╲                  │ ││
│                  │  │  └──────────────────────────────────┘ ││
│                  │  │                                       ││
│                  │  │  ┌──────────────────────────────────┐ ││
│                  │  │  │  RECENT POSTS                    │ ││
│                  │  │  │  ┌────────────────────────────┐  │ ││
│                  │  │  │  │ 🧵 Post text here...     👍 │  │ ││
│                  │  │  │  │   24 likes · 5 replies      │  │ ││
│                  │  │  │  ├────────────────────────────┤  │ ││
│                  │  │  │  │ 🧵 Another post...       👎 │  │ ││
│                  │  │  │  │   8 likes · 1 reply         │  │ ││
│                  │  │  │  └────────────────────────────┘  │ ││
│                  │  │  └──────────────────────────────────┘ ││
│                  │  │                                       ││
│                  │  │  ┌──────────────────────────────────┐ ││
│                  │  │  │  UPCOMING SCHEDULED              │ ││
│                  │  │  │  📅 Today 3:00 PM - Post about   │ ││
│                  │  │  │    product launch                 │ ││
│                  │  │  │  📅 Tomorrow 10:00 AM - Weekly   │ ││
│                  │  │  │    tips thread                    │ ││
│                  │  │  └──────────────────────────────────┘ ││
│                  │  └──────────────────────────────────────┘│
├──────────────────┴──────────────────────────────────────────┤
│  Footer: © 2026 ThreadSage                               │
└─────────────────────────────────────────────────────────────┘
```

### Design System

| Element | Specification |
|---------|---------------|
| **Font** | Inter (sans-serif), system fallback |
| **Color Palette** | Indigo primary (#4F46E5), warm gray neutrals |
| **Dark Mode** | Full dark mode support via Tailwind `dark:` class |
| **Responsive** | Desktop-first (min 1280px), tablet fallback (768px) |
| **Loading States** | Skeleton loaders everywhere |
| **Empty States** | Illustration + CTA for empty lists |
| **Error States** | Toast notifications + inline error messages |

### Key Design Principles

1. **One-click publish**: Composer always accessible, max 3 clicks to publish
2. **Progressive disclosure**: Show summary first, drill down on click
3. **Optimistic UI**: Post appears immediately, sync status shows in background
4. **Keyboard shortcuts**: Cmd+Enter to post, Cmd+K for search
5. **Real-time indicators**: Green dot = synced, yellow = syncing, red = error
---

## 9. Non-Functional Requirements

### Performance

| Requirement | Target |
|-------------|--------|
| Dashboard load time | < 2s (p95) |
| API response time (p95) | < 500ms |
| LLM generation time | < 5s (including retries) |
| Concurrent users | Support 1,000 concurrent users at launch |
| Database query time | < 100ms for indexed queries |
| Image upload processing | < 3s for 10MB image |

### Security

| Area | Requirement |
|------|-------------|
| **Data in transit** | TLS 1.3 for all HTTP traffic |
| **Data at rest** | AES-256-GCM for OAuth tokens |
| **Database encryption** | PostgreSQL TDE (Transparent Data Encryption) |
| **API Authentication** | JWT-based session tokens (15min expiry) + refresh tokens |
| **Rate Limiting** | 100 requests/min per user per endpoint group |
| **OAuth Tokens** | Never logged, never exposed to frontend |
| **CORS** | Whitelist only production domain + localhost dev |
| **HSTS** | Enabled with 1-year max-age |
| **XSS/CSRF** | Content Security Policy headers + CSRF tokens |
| **Input Validation** | Zod schemas on all API inputs |

### Rate Limiting Strategy

```
┌─────────────────────────────────────────────────────────┐
│  Rate Limiter (NestJS @nestjs/throttler)                │
├─────────────────────────────────────────────────────────┤
│  Global:      200 req/min per IP                        │
│  Auth:         10 req/min per IP (prevent brute force)  │
│  API:         100 req/min per user                      │
│  LLM Gen:      20 req/hr per user                       │
│  Publish:      50 req/hr per account (Threads API cap)  │
│  Media Upload: 30 req/hr per user                       │
│  Export:       10 req/hr per user                       │
└─────────────────────────────────────────────────────────┘
```

Threads API rate limits are the bottleneck:
- **Formula**: 4,800 × (last 24h impressions) = API calls per 24h per account
- **Post limit**: 250 posts per week per account
- **Reply limit**: 1,000 replies per week per account
- **Search limit**: 500 keyword searches per week per account

Our backend MUST enforce these limits client-side BEFORE calling Threads API.

### Error Handling

| Scenario | Response | User Experience |
|----------|----------|-----------------|
| Threads API down | 502 with retry header | "Threads is temporarily unavailable. Retrying automatically..." |
| Token expired | 401 → auto-refresh | Silent refresh, no user interruption |
| Rate limited | 429 with Retry-After | "You've reached the limit. Try again in X minutes." |
| LLM timeout | 504 with retry option | "AI generation timed out. Try again or use a shorter prompt." |
| Validation error | 400 with field-level errors | Inline field errors in form |
| Network error | Retry 3x with backoff | "Connection issue. Retrying..." |
| Upload too large | 413 | "File too large. Max 100MB." |
| Duplicate schedule | 409 | "This time slot is already scheduled." |

### Reliability & Availability

- **Uptime target**: 99.9% (excluding Meta API outages)
- **Backup**: Daily PostgreSQL backup to S3-compatible storage
- **Data retention**: 90 days of metrics, forever for posts/media
- **Graceful degradation**: If LLM is down, manual posting still works
- **Webhook resilience**: Queue-based processing with DLQ (Dead Letter Queue) for failed webhooks

### Monitoring & Observability

| Tool | Purpose |
|------|---------|
| **Sentry** | Error tracking (frontend + backend) |
| **OpenTelemetry** | Distributed tracing |
| **Winston/Pino** | Structured JSON logging |
| **Health check** | `GET /api/health` — DB, LLM, Threads API |
| **Metrics endpoint** | `GET /api/metrics` — Prometheus format |

### Scalability

| Component | Strategy |
|-----------|----------|
| **Frontend** | Static export via Next.js, CDN-cached |
| **Backend** | Horizontal scaling via Docker Compose `replicas` |
| **Database** | Connection pooling via PgBouncer |
| **Media Storage** | S3-compatible (MinIO for dev, AWS S3 for prod) |
| **Caching** | In-memory cache for dashboard metrics (5-min TTL) |
| **Queue** | Bull/BullMQ for scheduled posts & webhook processing |

---

## 10. Recommended Project Structure

```
socmed-manager/
├── docs/
│   └── PRD.md                          # This document
├── frontend/                           # Next.js + TypeScript + Tailwind CSS
│   ├── app/                            # App Router pages
│   │   ├── (dashboard)/                # Dashboard layout group
│   │   │   ├── overview/               # Overview page
│   │   │   ├── content/                # Content composer
│   │   │   ├── calendar/               # Content calendar
│   │   │   ├── media/                  # Media library
│   │   │   ├── replies/                # Reply management
│   │   │   └── settings/               # Settings
│   │   ├── auth/                       # Auth pages
│   │   └── layout.tsx                  # Root layout
│   ├── components/                     # Shared components
│   │   ├── ui/                         # UI primitives (shadcn/ui)
│   │   ├── dashboard/                  # Dashboard widgets
│   │   ├── content/                    # Composer components
│   │   └── media/                      # Media components
│   ├── lib/                            # Utilities & API clients
│   │   ├── api/                        # API client functions
│   │   ├── hooks/                      # Custom React hooks
│   │   └── utils/                      # Helper functions
│   └── ...
├── backend/                            # NestJS + Prisma + PostgreSQL
│   ├── prisma/
│   │   └── schema.prisma               # Database schema
│   ├── src/
│   │   ├── modules/
│   │   │   ├── auth/                   # OAuth module
│   │   │   ├── accounts/               # Accounts module
│   │   │   ├── content/                # Content generation + posting
│   │   │   ├── analytics/              # Analytics module
│   │   │   ├── media/                  # Media module
│   │   │   ├── replies/                # Replies module
│   │   │   ├── export/                 # Export module
│   │   │   ├── webhooks/               # Threads webhooks
│   │   │   └── llm/                    # LLM integration module
│   │   ├── common/
│   │   │   ├── guards/                 # Auth guards
│   │   │   ├── decorators/             # Custom decorators
│   │   │   ├── filters/                # Exception filters
│   │   │   ├── interceptors/           # Logging, timing
│   │   │   └── pipes/                  # Validation pipes
│   │   └── main.ts
│   ├── test/
│   └── ...
├── docker/
│   ├── Dockerfile.frontend
│   ├── Dockerfile.backend
│   └── docker-compose.yml
└── README.md
```

---

## 11. Open Questions / Decisions Needed

| # | Question | Suggested Decision |
|---|----------|-------------------|
| Q1 | **Pricing model?** | Freemium: 1 account free, paid for 3+ accounts & advanced analytics |
| Q2 | **Self-hosted or cloud?** | Start cloud-only (SaaS), consider self-hosted option for v3 |
| Q3 | **Media storage backend?** | MinIO for dev, AWS S3 for production |
| Q4 | **Email/password auth as fallback?** | Yes — MVP uses email/password login (NextAuth Credentials + Nest JWT). Threads OAuth is connect-only for multi-account management, not login identity |
| Q5 | **Custom domain for reports?** | v2 feature |
| Q6 | **Mobile app?** | Start responsive web only; native app in v3 |

---

## 12. Appendices

### A. Threads API Reference (Key Endpoints)

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `POST /{user-id}/threads` | POST | Create & publish posts |
| `GET /{user-id}/threads` | GET | List recent posts |
| `GET /{media-id}` | GET | Get post details & metrics |
| `POST /{media-id}/replies` | POST | Reply to a post |
| `GET /{media-id}/insights` | GET | Post-level analytics |
| `GET /{user-id}/threads/insights` | GET | Account-level analytics |
| `DELETE /{media-id}` | DELETE | Delete a post |

### B. Glossary

| Term | Definition |
|------|------------|
| **Threads** | Meta's text-based social platform (Twitter/X competitor) |
| **OAuth 2.0** | Industry-standard protocol for authorization |
| **LLM** | Large Language Model (e.g., GPT-4o, Claude) |
| **Prisma** | Type-safe ORM for Node.js + TypeScript |
| **NestJS** | Progressive Node.js framework for building server-side apps |
| **Webhook** | Real-time HTTP callback for event notifications |

---

*End of PRD — ThreadSage v1.0*
