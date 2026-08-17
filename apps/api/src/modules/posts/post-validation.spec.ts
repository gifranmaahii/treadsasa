import { BadRequestException } from '@nestjs/common'
import { validatePostDraft } from './post-validation'

describe('validatePostDraft (ADR-0011)', () => {
  it('rejects text over the shared limit', () => {
    expect(() => validatePostDraft({ text: 'x'.repeat(501) })).toThrow(BadRequestException)
    expect(() => validatePostDraft({ text: 'x'.repeat(500) })).not.toThrow()
  })

  it('rejects poll+media, GIF+media, GIF+poll combos', () => {
    expect(() => validatePostDraft({ pollOptions: ['a', 'b'], mediaIds: ['m1'] })).toThrow(BadRequestException)
    expect(() => validatePostDraft({ gifAttachment: { url: 'g' }, mediaIds: ['m1'] })).toThrow(BadRequestException)
    expect(() => validatePostDraft({ gifAttachment: { url: 'g' }, pollOptions: ['a', 'b'] })).toThrow(BadRequestException)
  })

  it('rejects poll outside min/max options', () => {
    expect(() => validatePostDraft({ pollOptions: ['a'] })).toThrow(BadRequestException)
    expect(() => validatePostDraft({ pollOptions: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'] })).toThrow(
      BadRequestException,
    )
  })

  it('rejects topic tag over shared max', () => {
    expect(() => validatePostDraft({ topicTag: 'x'.repeat(51) })).toThrow(BadRequestException)
    expect(() => validatePostDraft({ topicTag: 'halo' })).not.toThrow()
  })

  it('passes a valid draft', () => {
    expect(() =>
      validatePostDraft({ text: 'post valid', pollOptions: ['a', 'b'], topicTag: 'tips' }),
    ).not.toThrow()
  })
})
