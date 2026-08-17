import { parseThreadsApiError, isTokenExpiredRule } from './threads-api-error'

describe('threads-api-error (ADR-0012)', () => {
  it('classifies subcode 463/467 as token expired', () => {
    const e463 = parseThreadsApiError({
      response: { data: { error: { type: 'OAuthException', error_subcode: 463, message: 'x' } } },
    })
    expect(e463.isTokenExpired).toBe(true)
    expect(e463.isTransient).toBe(false)
    const e467 = parseThreadsApiError({
      response: { data: { error: { error_subcode: 467, message: 'x' } } },
    })
    expect(e467.isTokenExpired).toBe(true)
  })

  it('classifies code 190 / OAuthException / HTTP 401 as token expired', () => {
    expect(
      parseThreadsApiError({ response: { data: { error: { code: 190, type: 'OAuthException' } } } }).isTokenExpired,
    ).toBe(true)
    expect(parseThreadsApiError({ response: { status: 401 } }).isTokenExpired).toBe(true)
    expect(isTokenExpiredRule({ response: { status: 401 } })).toBe(true)
    expect(isTokenExpiredRule({ response: { data: { error: { code: 190 } } } })).toBe(true)
    expect(isTokenExpiredRule({ response: { data: { error: { code: 4 } } } })).toBe(false)
  })

  it('classifies rate limit (4/17/32) as transient', () => {
    const e = parseThreadsApiError({ response: { data: { error: { code: 17, message: 'too many' } } } })
    expect(e.isTransient).toBe(true)
    expect(e.message).toContain('rate limit')
  })

  it('classifies 5xx as transient server error', () => {
    const e = parseThreadsApiError({ message: 'boom', response: { status: 500 } })
    expect(e.isTransient).toBe(true)
    expect(e.message).toContain('server error')
  })

  it('classifies 403 as token expired/forbidden (dengan apiError)', () => {
    const e = parseThreadsApiError({
      response: { status: 403, data: { error: { message: 'forbidden' } } },
    })
    expect(e.isTokenExpired).toBe(true)
  })
})
