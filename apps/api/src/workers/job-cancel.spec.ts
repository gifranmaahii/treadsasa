import { shouldCancelJob } from './job-cancel'

describe('shouldCancelJob', () => {
  const automationIds = new Set(['auto-1'])

  it('cancels normal prefixed jobs of the account', () => {
    expect(shouldCancelJob({ id: 'ai-auto-acct-x-2026-08-09-1', data: {}, accountId: 'acct-x', automationIds })).toBe(true)
    expect(shouldCancelJob({ id: 'ai-refill-acct-x-2026-08-09', data: {}, accountId: 'acct-x', automationIds })).toBe(true)
    expect(shouldCancelJob({ id: 'ai-learning-acct-x-2026-08-09', data: {}, accountId: 'acct-x', automationIds })).toBe(true)
  })

  it('cancels zombie undefined job whose automationId belongs to this account', () => {
    expect(
      shouldCancelJob({
        id: 'ai-auto-undefined-2026-08-08-2',
        data: { automationId: 'auto-1' },
        accountId: 'acct-x',
        automationIds,
      }),
    ).toBe(true)
  })

  it('does NOT cancel undefined job of another automation', () => {
    expect(
      shouldCancelJob({
        id: 'ai-auto-undefined-2026-08-08-2',
        data: { automationId: 'auto-OTHER' },
        accountId: 'acct-x',
        automationIds,
      }),
    ).toBe(false)
  })

  it('does NOT cancel jobs of other accounts', () => {
    expect(shouldCancelJob({ id: 'ai-auto-other-y-2026-08-09-1', data: {}, accountId: 'acct-x', automationIds })).toBe(false)
  })
})
