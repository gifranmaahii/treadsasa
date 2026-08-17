import type { AiAutomation, AiPersona } from '@prisma/client'
import { toPersonaContext, toAutomationConfig, slotTimesOf } from './index'

function personaRow(overrides: Partial<AiPersona> = {}): AiPersona {
  return {
    id: 'p1',
    userId: 'u1',
    accountId: 'a1',
    personaType: 'personal',
    displayName: 'Rahadian',
    niche: 'produktivitas',
    voiceStyle: 'santai',
    bio: 'Halo',
    language: 'id',
    targetAudience: { geo: 'ID', interests: ['teknologi'] },
    learningNotes: 'note',
    trendNote: { name: 'Substitusi' },
    trendNoteExpiresAt: new Date('2026-08-17'),
    goals: ['g1'],
    links: [{ title: 'X', url: 'https://x', type: 'affiliate' }],
    trendingCache: [],
    trendingFetchedAt: null,
    isActive: true,
    createdAt: new Date('2026-08-01'),
    updatedAt: new Date('2026-08-01'),
    ...overrides,
  } as AiPersona
}

function automationRow(overrides: Partial<AiAutomation> = {}): AiAutomation {
  return {
    id: 'au1',
    userId: 'u1',
    accountId: 'a1',
    personaId: 'p1',
    enabled: true,
    postsPerDay: 2,
    ctaRate: 20,
    bioRate: 20,
    withImages: false,
    preferredTimes: ['07:30', '19:00'],
    timezone: 'Asia/Jakarta',
    topicsPool: null,
    lastRunAt: null,
    nextRunAt: new Date('2026-08-10'),
    createdAt: new Date('2026-08-01'),
    updatedAt: new Date('2026-08-01'),
    ...overrides,
  } as AiAutomation
}

describe('context models', () => {
  it('maps persona row → domain context', () => {
    const ctx = toPersonaContext(personaRow())
    expect(ctx.id).toBe('p1')
    expect(ctx.properties.niche).toBe('produktivitas')
    expect(ctx.properties.targetAudience?.geo).toBe('ID')
    expect(ctx.trendNote).toEqual({ name: 'Substitusi' })
    expect(ctx.links[0].type).toBe('affiliate')
  })

  it('normalizes null/empty fields', () => {
    const ctx = toPersonaContext(personaRow({ targetAudience: null, trendNote: null, links: null }))
    expect(ctx.properties.targetAudience).toBeNull()
    expect(ctx.trendNote).toBeNull()
    expect(ctx.links).toEqual([])
  })

  it('maps automation row → config', () => {
    const cfg = toAutomationConfig(automationRow())
    expect(cfg.postsPerDay).toBe(2)
    expect(cfg.preferredTimes).toEqual(['07:30', '19:00'])
    expect(cfg.timezone).toBe('Asia/Jakarta')
  })

  it('slotTimesOf slices to postsPerDay with default fallback', () => {
    expect(slotTimesOf({ preferredTimes: ['07:30', '19:00', '12:00'], postsPerDay: 2 })).toEqual([
      '07:30',
      '19:00',
    ])
    expect(slotTimesOf({ preferredTimes: [], postsPerDay: 1 })).toEqual(['09:00'])
  })
})
