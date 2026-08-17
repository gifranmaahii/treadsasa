import { ctaLinkType, CtaLink } from './goals'

describe('ctaLinkType — disclosure hashtag per jenis CTA link', () => {
  it('default ke affiliate utk link lama tanpa type (backward compat)', () => {
    const old: CtaLink = { title: 'Produk', url: 'https://x.com' }
    expect(ctaLinkType(old)).toBe('affiliate')
  })

  it('mengembalikan type eksplisit', () => {
    expect(ctaLinkType({ title: 'A', url: 'https://a.com', type: 'sponsor' })).toBe('sponsor')
    expect(ctaLinkType({ title: 'B', url: 'https://b.com', type: 'own' })).toBe('own')
    expect(ctaLinkType({ title: 'C', url: 'https://c.com', type: 'affiliate' })).toBe('affiliate')
  })

  it('type tidak valid jatuh ke affiliate (default aman)', () => {
    expect(ctaLinkType({ title: 'X', url: 'https://x.com', type: 'paid' as CtaLink['type'] })).toBe(
      'affiliate',
    )
  })
})
