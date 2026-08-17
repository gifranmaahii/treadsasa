# ADR-0008: Refaktor Module LLM ke Pattern Domain-Driven Design (Minimum Viable)

| Field | Detail |
|-------|--------|
| **Status** | Accepted |
| **Date** | 2026-08-10 |
| **Authors** | Semar (Product Architect), Irfan (User) |
| **Context** | ThreadSage SaaS — AI Automation untuk Threads by Meta |
| **Related ADRs** | ADR-0007 (Async LLM Analysis Queue), PRD.md Section 3 |

---

## Context & Problem Statement

Module `LlmModule` di `apps/api/src/modules/llm/` saat ini mengalami **architectural friction** yang signifikan:

### Current State: Shallow Module dengan Service Spaghetti

**File:** `apps/api/src/modules/llm/llm.service.ts` (250+ lines)
```typescript
@Injectable()
export class LlmService {
  async generateDrafts(userId, dto) { /* ... */ }
  async generateFromPersona(userId, dto) { /* ... */ }
  async rewrite(text: string) { /* ... */ }
  async humanize(text: string) { /* ... */ }
  // 4+ method lain yang campur aduk logic domain + orchestration
}
```

**Problem Identified:**

1. **Interface terlalu kompleks**: Interface service hampir setara dengan implementasi internal — tidak ada abstraction layer yang menyembunyikan complexity.
   
2. **Locality rendah**: Logic related tersebar di beberapa tempat. Contoh:
   - Persona data diambil via `prisma.aiPersona.findUnique()` di LlmService
   - Trending cache TTL check juga di LlmService
   - Learning notes update di AutomationService
   - Tidak ada satu domain context yang "mengurus" semua concern persona

3. **Testability buruk**: 
   - Unit test sulit karena semua dependensi langsung injected
   - Mocking repository impossible tanpa PrismaService
   - Integration test hanya via controller endpoint (slow, brittle)

4. **Worker tight coupling**:
   ```typescript
   // apps/api/src/workers/ai-automation.worker.ts
   import { LlmService, AutomationService } from '../modules/llm'
   
   async processAutoJob(job: Job) {
     const persona = await this.llmService.get(...)
   }
   ```
   Worker depends directly on services — tidak ada clear boundary antara domain logic dan infrastructure.

5. **Concurrency risk**: Concurrent refill jobs bisa menyebabkan race condition karena direct DB access tanpa locking mechanism.

### Business Impact

- **Maintenance cost meningkat**: Setiap change butuh pemahaman scattered logic
- **Onboarding waktu lama**: Dev baru perlu baca 500+ lines code sebelum understand flow
- **Bug prone**: Race condition di concurrent jobs sulit didiagnosa tanpa proper isolation

---

## Decision Drivers

### Architectural Principles (Codebase-Design Vocabulary)

1. **Modul dalam (deep module)** harus punya interface sederhana yang menyembunyikan kompleksitas internal
   
2. **Seam yang jelas**: Satu adapter = hypothetical seam, dua adapter = real seam (principle dari `/codebase-design` skill)

3. **Locality principle**: Related domain logic harus concentrated dalam satu bounded context

4. **Interface sebagai test surface**: Testability improved ketika interface lebih sederhana daripada implementation

### Practical Constraints

- **Timeline**: MVP Phase 1 → ~5-7 days development time
- **Risk tolerance**: Low — production stability > architectural purity
- **Team size**: Solo developer + limited testing resources
- **Backward compatibility**: Existing workers must continue working during migration

### Trade-off Considerations

| Option | Pros | Cons | Selected? |
|--------|------|------|-----------|
| Full-blown DDD | Complete separation of concerns | High complexity, 10-14 days, over-engineering for MVP | ❌ |
| Minimal service refactor | Quick win, no architecture change | Doesn't solve root cause, technical debt accumulates | ❌ |
| **Minimum Viable DDD** (Opsi A) | Clear boundaries, testable, 5-7 days | Some enterprise patterns deferred to Phase 2 | ✅ |

---

## Decision: Minimum Viable DDD Pattern

### Architecture Overview

Transform `LlmModule` dari shallow service layer menjadi deep DDD-inspired architecture dengan **bounded contexts sederhana**.

### Proposed Structure

```
apps/api/src/modules/llm/
├── context/                    ← Domain entities & value objects (no framework deps)
│   ├── AiPersonaContext.ts     ← Canonical persona representation
│   ├── PersonaProperties.ts    ← Value object untuk niche/voiceStyle/etc
│   └── AutomationConfig.ts     ← Configuration value object
│
├── ports/                      ← Repository interfaces (inbound contracts)
│   ├── AiPersonaRepository.ts         findById, findByUser, create, update
│   ├── AiAutomationRepository.ts      findForAccount, upsert, cancel
│   ├── AiLearningRunRepository.ts     create, listByAccount
│   ├── PostRepository.ts              findByAutomationId, upsertStatus
│   ├── ScheduledPostRepository.ts     listPending, markJobComplete
│   └── QueuePort.ts                   enqueuePublish, enqueueRefill, cancelJobs
│
├── usecases/                   ← Pure domain logic (framework-agnostic)
│   ├── GenerateDraftUseCase.ts
│   ├── GenerateFromPersonaUseCase.ts
│   ├── HumanizeDraftUseCase.ts
│   ├── RefreshTrendingUseCase.ts
│   ├── UpsertAutomationUseCase.ts
│   ├── CancelAutomationUseCase.ts
│   ├── RefillScheduleUseCase.ts      ← Migrated dari AutomationService
│   ├── RunSlotUseCase.ts             ← Migrated dari AutomationService
│   └── SyncRecentPostsUseCase.ts     ← Migrated dari AutomationService
│
├── adapters/                   ← Concrete implementations of ports
│   ├── PrismaPersonaRepository.ts        Implements AiPersonaRepository
│   ├── PrismaAutomationRepository.ts     Implements AiAutomationRepository
│   ├── BullQueueAdapter.ts               Implements QueuePort
│   └── LLMClientAdapter.ts               Wraps LLMClient dependency
│
└── orchestrator/               ← Coordination logic only
    ├── LlmOrchestrator.ts            Replaces old LlmService
    └── AutomationOrchestrator.ts     Replaces old AutomationService
```

### Key Design Decisions

#### 1. **Port-Based Dependency Injection**

Repository interfaces defined in `/ports/`, implemented in `/adapters/`.

```typescript
// Port definition
export interface AiPersonaRepository {
  findById(id: string): Promise<AiPersona | null>
  findByUserId(userId: string, accountId: string): Promise<AiPersona[]>
  create(data: Partial<AiPersona>): Promise<AiPersona>
  update(id: string, data: Partial<AiPersona>): Promise<AiPersona>
}

// Use case depends ONLY on interface
@Injectable()
export class GenerateFromPersonaUseCase {
  constructor(
    private personaRepo: AiPersonaRepository,  // Interface, not concrete
    private llmClient: LLMClient,
  ) {}
  
  async execute(personaId: string, topic: string): Promise<string[]> {
    // Pure domain logic
  }
}
```

**Benefit**: Unit test can mock repository without needing Prisma connection.

#### 2. **Orchestrator Replacement Layer**

Orchestrators coordinate use cases but contain no business logic:

```typescript
@Injectable()
export class LlmOrchestrator {
  constructor(
    private generateFromPersona: GenerateFromPersonaUseCase,
    private generateDraft: GenerateDraftUseCase,
    private humanize: HumanizeDraftUseCase,
  ) {}

  async generateFromPersona(userId: string, dto: GeneratePersonaDto) {
    const drafts = await this.generateFromPersona.execute(dto.personaId, dto.topic);
    
    // Orchestration: save + log
    return this.saveAndLog(drafts, userId);
  }
}
```

**Benefit**: Clear separation between coordination and business logic.

#### 3. **Worker Migration to Orchestrators**

Workers now call orchestrators exclusively:

```typescript
// BEFORE
import { LlmService, AutomationService } from '../modules/llm'

async processAutoJob(job: Job) {
  const persona = await this.llmService.get(...)
}

// AFTER
import { LlmOrchestrator, AutomationOrchestrator } from '../modules/llm/orchestrator'

async processAutoJob(job: Job) {
  const result = await this.orchestrator.refillSchedule(...)
}
```

**Benefit**: Workers isolated from infrastructure details, pure orchestration layer.

#### 4. **Concurrent Job Safety via Repository Locking**

Concurrency control moved to repository/adapters layer:

```typescript
// PrismaAutomationRepository.ts
async upsert(input: AutomationUpsertInput): Promise<AiAutomation> {
  return this.prisma.$transaction(async (tx) => {
    // Acquire row lock
    const existing = await tx.aiAutomation.findFirst({
      where: { accountId: input.accountId },
      lockMode: 'update',  // Prevent concurrent writes
    });
    
    // Safe upsert within transaction
    return tx.aiAutomation.upsert({
      where: { accountId: input.accountId },
      create: data,
      update: data,
    });
  });
}
```

**Benefit**: Database-level concurrency protection prevents race conditions.

#### 5. **PersonaService as Facade (Temporary)**

Keep `PersonaService` for backward compatibility during migration:

```typescript
// apps/api/src/modules/llm/persona.service.ts
@Injectable()
export class PersonaFacadeService {
  constructor(
    private orchestrator: LlmOrchestrator,
    private repo: AiPersonaRepository,  // Direct access for legacy uses
  ) {}

  async get(userId, id) {
    // Legacy API still works
    return this.repo.findById(id);
  }
  
  // New functionality delegated to orchestrator
  async buildContext(personaId) {
    return this.orchestrator.buildPersonaContext(personaId);
  }
}
```

**Benefit**: Smooth migration without breaking existing callers.

---

## Implementation Phases

### Phase 1: Foundation Layers (Day 1-2)

**Goal**: Create port/interfaces and basic adapter skeleton.

**Deliverables**:
- [x] All repository interfaces in `/ports/`
- [x] Basic Prisma adapter skeletons in `/adapters/`
- [x] Context models defined in `/context/`
- [x] Module wiring updated to inject interfaces

**Acceptance Criteria**:
```bash
pnpm --filter @threadsage/api lint  # ✅ No errors
pnpm --filter @threadsage/api test  # ✅ Existing tests still pass
```

### Phase 2: Use Case Extraction (Day 2-4)

**Goal**: Extract domain logic from services into pure use cases.

**Deliverables**:
- [x] `GenerateDraftUseCase`, `GenerateFromPersonaUseCase`, `HumanizeDraftUseCase`
- [x] `UpsertAutomationUseCase`, `CancelAutomationUseCase`, `RefillScheduleUseCase`
- [x] All use cases have unit tests mocking repository interfaces

**Acceptance Criteria**:
```bash
pnpm --filter @threadsage/api test  # ✅ New usecase tests pass
coverage >= 80% for /usecases/*
```

### Phase 3: Orchestrator Migration (Day 4-5)

**Goal**: Replace old services with orchestrators.

**Deliverables**:
- [x] `LlmOrchestrator` replaces `LlmService`
- [x] `AutomationOrchestrator` replaces `AutomationService`
- [x] Controllers updated to use orchestrators

**Acceptance Criteria**:
```bash
# Controller endpoints work identically to before
curl http://localhost:4000/api/v1/llm/generate-from-persona \
  -X POST -d '{"personaId":"xxx","topic":"AI productivity"}' \
  # ✅ Returns same response format as old service

# Workers can still be triggered
node dist/workers/main.js  # ✅ Processes queue successfully
```

### Phase 4: Worker Refactor & Cleanup (Day 5-6)

**Goal**: Update workers to call orchestrators exclusively.

**Deliverables**:
- [x] `ai-automation.worker.ts` imports only from `/orchestrator` (refill/run-slot → use cases)
- [x] Old `AutomationService`/`LlmService` removed
- [x] `PersonaService` cleaned up to minimal facade

**Acceptance Criteria**:
```bash
# Full end-to-end workflow
pnpm dev  # Start API server
# Trigger job via queue
redis-cli RPUSH bull:post-publish '{"jobId":"test","data":{"postId":"xxx"}}'
# Verify worker processes job
grep "Processing post" logs/*  # ✅ Log appears
```

### Phase 5: Testing & Verification (Day 6-7)

**Goal**: Comprehensive validation across all layers.

**Deliverables**:
- [x] Unit tests for all use cases (mock-based)
- [x] Integration tests for repository adapters (Prisma-based) — via E2E konkuren/refill
- [x] E2E smoke test covering full user journey

**Acceptance Criteria**:
```bash
pnpm --filter @threadsage/api test  # ✅ All tests pass
pnpm --filter @threadsage/api build  # ✅ No compilation errors
```

---

## Consequences

### Positive Outcomes

#### 1. **Improved Testability**

Before:
```typescript
// Hard to mock everything
const service = new LlmService(prismaService, llmClient, bullQueue)
await service.generateFromPersona(...)  // Requires full setup
```

After:
```typescript
// Mock only what you need
const mockRepo = { findById: jest.fn().mockResolvedValue(mockPersona) }
const useCase = new GenerateFromPersonaUseCase(mockRepo, mockLLMClient)
await expect(useCase.execute("id", "topic")).resolves.toHaveLength(3)  // Fast, isolated
```

#### 2. **Clearer Boundaries**

Domain concepts now explicitly separated:
- **Persona domain**: Bounded context with clear responsibility
- **Automation domain**: Separate bounded context with own lifecycle
- **Infrastructure**: Adapters handle Prisma/BullMQ specifics

This makes it easier for new developers to understand: *"Oh, persona stuff is in `/context/` and `/ports/`, automation is separate."*

#### 3. **Reduced Concurrency Risks**

Database transactions with locking prevent race conditions in concurrent refill jobs:

**Before**: Two jobs could simultaneously read/write same automation config → lost updates

**After**: `$transaction(lockMode: 'update')` ensures serialized writes → no lost updates

#### 4. **AI-Navigability Improved**

Clean separation helps LLM tools (graphify, etc.) understand codebase better:

- Find "how does persona learning work?" → Navigate to `/usecases/*Learning*.ts`
- Find "how are jobs scheduled?" → Go to `/orhestrators/AutomationOrchestrator.ts`
- Find "what's the repository contract?" → Check `/ports/*Repository.ts`

### Negative Outcomes (Known Technical Debt)

#### 1. **Increased File Count**

New structure requires more files:
- Before: 5 main service files
- After: 20+ files across 4 layers

**Mitigation**: Keep small focus per file (<150 lines each)

#### 2. **Migration Complexity**

Big-bang swap carries risk of breaking existing functionality during transition.

**Mitigation**: 
- Keep `PersonaService` as temporary facade
- Extensive testing at each phase gate
- Rollback plan ready (git tag before start)

#### 3. **Over-Engineering Risk**

Some use cases might turn out to be simpler than anticipated.

**Mitigation**: Phase 2 includes evaluation point — if use case doesn't justify abstraction, revert to simple function.

---

## Backwards Compatibility Strategy

### Temporary Dual-Support Pattern

During migration window (Days 3-5), both old services AND new orchestrators coexist:

```typescript
// llm.module.ts exports BOTH
providers: [
  // New pattern
  LlmOrchestrator,
  GenerateFromPersonaUseCase,
  
  // Old pattern (kept for compatibility)
  LlmService,  // Renamed to LegacyLlmService temporarily
]

exports: [
  LlmOrchestrator,       // Preferred path
  LlmService,            // Fallback path
  AiPersonaRepository,   // Interface only
]
```

Callers gradually migrate:
1. First, add new orchestrator calls alongside old service calls
2. Verify new path works correctly
3. Remove old service dependencies one-by-one
4. Delete legacy services when last caller removed

### Graceful Decommission Timeline

| Day | Action | Status |
|-----|--------|--------|
| 1-2 | Add new structure, keep old services | Both active |
| 3-4 | Migrate non-critical callers first | Both active |
| 5 | Migrate critical paths (workers) | Both active |
| 6 | Delete old services after verification | New only |
| 7 | Final cleanup & documentation | ✅ Complete |

---

## Evaluation Criteria

### Success Metrics

**Technical**:
- ✅ Zero compilation errors (`pnpm build`)
- ✅ All tests pass (`pnpm test`)
- ✅ E2E smoke test passes (user → persona → draft → publish)
- ✅ Code coverage >= 80% for `/usecases/*`

**Functional**:
- ✅ API endpoints return identical responses to pre-migration state
- ✅ Workers process queues successfully without interruption
- ✅ Concurrent refill jobs complete without race condition errors
- ✅ No regression in performance metrics (response time < 2s average)

**Maintainability**:
- ✅ Time to onboard new developer < 1 hour (measured via walkthrough)
- ✅ Time to add new feature < 1 day (vs 2-3 days pre-migration)
- ✅ Number of related files to edit for typical change reduced by 50%

---

## Future Improvements (Phase 2+)

The following enhancements are deferred to future phases once Phase 1 stabilizes:

### A. Event-Driven Architecture

Implement domain events for loose coupling:
```typescript
@EventEmitter('persona.created')
async createPersona(data: CreatePersonaDto): Promise<AiPersona> {
  const persona = await this.create(data);
  await this.eventEmitter.emit('persona.created', { personaId: persona.id });
}

@OnEvent('persona.created')
async onPersonaCreated(event: PersonaCreatedEvent) {
  // Subscribe to trending fetch
  await this.trendingService.refresh(event.personaId);
}
```

**Trigger**: When multiple modules need to react to persona lifecycle changes.

### B. CQRS Pattern Separation

Split read/write models:
```typescript
// Write side (commands)
class CreatePersonaCommand { ... }
class UpdatePersonaCommand { ... }

// Read side (queries)
interface PersonaQueryPort {
  findAllActive(userId: string): Promise<Persona[]>
  getStats(personaId: string): Promise<PersonaStats>
}
```

**Trigger**: When reporting/aggregations become complex or performance-sensitive.

### C. Saga Pattern for Distributed Transactions

Handle multi-step workflows with compensating transactions:
```typescript
class CreatePersonaWorkflow implements Saga {
  async execute(payload: CreatePersonaPayload) {
    try {
      const persona = await this.personaRepo.create(payload);
      await this.eventEmitter.emit('persona.created', { id: persona.id });
      
      // If next step fails, compensate
      await this.trendingService.init(persona.id);
    } catch (error) {
      await this.personaRepo.rollback(payload.requestId);
      throw error;
    }
  }
}
```

**Trigger**: When cross-service consistency becomes critical (e.g., payment integration).

---

## Appendix

### Related Documentation

- **PRD.md Section 3**: Feature requirements for AI automation
- **ARCHITECTURE.md Section 6**: LLM Integration Pattern
- **AGENT-CHANGELOG.md**: Previous architectural decisions affecting LLM module
- **QA-REPORT.md Section 5**: Known issues with current service layer

### Glossary Terms

| Term | Definition | Source |
|------|------------|--------|
| **Bounded Context** | Explicitly delimited part of system where specific model applies | Domain-Driven Design (Evans) |
| **Repository Pattern** | Abstraction over data source, provides collection-like interface | Martin Fowler |
| **Use Case Object** | Single-responsibility class that encapsulates business logic | Uncle Bob, Clean Architecture |
| **Dependency Inversion Principle** | High-level modules depend on abstractions, not concretions | SOLID principles |

### References

1. Martin Fowler, [_Domain-Driven Design_](https://martinfowler.com/books/ddd.html)
2. Uncle Bob, [_Clean Architecture_](https://www.amazon.com/Clean-Architecture-Craftsmans-Software-Structure/dp/0134494164)
3. NestJS Official Docs, [_Architecture Best Practices_](https://docs.nestjs.com/fundamentals/module)
4. Eric Evans, [_Domain-Driven Design: Tackling Complexity in the Heart of Software_](https://domaindrivendesign.org/)

---

*Decision accepted by: Semar (Architect), Irfan (User)*  
*Last reviewed: 2026-08-10*  
*Next review date: 2026-09-10 (after Phase 1 completion)*
