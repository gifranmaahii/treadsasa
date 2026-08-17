import { parseAppConfig } from './app-config'

describe('parseAppConfig (ADR-0016)', () => {
  it('parses single legacy env', () => {
    const c = parseAppConfig({ THREADS_CLIENT_ID: ' id1 ', THREADS_CLIENT_SECRET: ' s1 ' })
    expect(c).toEqual({ apps: [{ id: 'id1', secret: 's1' }], mode: 'single' })
  })

  it('parses multi comma arrays', () => {
    const c = parseAppConfig({
      THREADS_CLIENT_IDS: 'a, b, c',
      THREADS_CLIENT_SECRETS: 'x, y, z',
    })
    expect(c.mode).toBe('multi')
    expect(c.apps).toHaveLength(3)
    expect(c.apps[1]).toEqual({ id: 'b', secret: 'y' })
  })

  it('throws on mismatch lengths (gagal cepat saat boot)', () => {
    expect(() =>
      parseAppConfig({ THREADS_CLIENT_IDS: 'a,b', THREADS_CLIENT_SECRETS: 'x' }),
    ).toThrow(/!=/)
  })

  it('throws when single env missing', () => {
    expect(() => parseAppConfig({})).toThrow(/required/)
  })
})
