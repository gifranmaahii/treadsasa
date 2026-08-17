/** Taksonomi error Threads API — satu sumber (publisher & analytics), pure + unit-tested. */

export interface ThreadsApiError {
  message: string
  isTransient: boolean
  isTokenExpired: boolean
  type?: string
  code?: number
  error_subcode?: number
  fbtrace_id?: string
}

/** Aturan token kedaluwarsa (code 190 / OAuthException / HTTP 401) — dedup publisher & analytics. */
export function isTokenExpiredRule(err: unknown): boolean {
  const e = err as { response?: { data?: { error?: { code?: number; type?: string } }; status?: number } }
  const apiError = e?.response?.data?.error
  return !!(
    apiError?.code === 190 ||
    apiError?.type === 'OAuthException' ||
    e?.response?.status === 401
  )
}

/** Quota akun tester app penuh (multi-app rotation, ADR-0016) — maju ke app berikutnya. */
export function isQuotaExhausted(err: unknown): boolean {
  const e = err as { response?: { data?: { error?: { message?: string; code?: number } } } }
  const apiError = e?.response?.data?.error
  if (!apiError) return false
  const msg = apiError.message ?? ''
  // Meta: app tester limit tercapai → OAuthException dengan pesan "users"/"testers"/"limit"
  return /(maximum|limit).{0,40}(users|testers)/i.test(msg)
}

/** Klasifikasi lengkap error Threads API (subcode Meta + rate limit + status HTTP). */
export function parseThreadsApiError(err: any): ThreadsApiError {
  const error: ThreadsApiError = {
    message: err.message || 'Unknown error',
    isTransient: true,
    isTokenExpired: false,
  }

  if (err.response?.data?.error) {
    const apiError = err.response.data.error
    error.type = apiError.type
    error.code = apiError.code
    error.error_subcode = apiError.error_subcode
    error.fbtrace_id = apiError.fbtrace_id

    if (apiError.message) {
      error.message = apiError.message
    }

    const isOAuthException = apiError.type === 'OAuthException'
    const isTokenCode = apiError.code === 190

    if (apiError.error_subcode === 463) {
      error.isTokenExpired = true
      error.isTransient = false
      error.message = 'Token has expired. Please reconnect your Threads account.'
    } else if (apiError.error_subcode === 467) {
      error.isTokenExpired = true
      error.isTransient = false
      error.message = 'Token has been revoked. Please reconnect your Threads account.'
    } else if (isOAuthException && isTokenCode) {
      error.isTokenExpired = true
      error.isTransient = false
      if (!error.message.startsWith('Token')) {
        error.message = 'Access token is invalid or expired. Please reconnect your Threads account.'
      }
    }

    if (apiError.code === 4 || apiError.code === 17 || apiError.code === 32) {
      error.isTransient = true
      error.message = `Threads API rate limit reached: ${apiError.message}`
    }

    if (apiError.code === 24) {
      error.isTransient = true
      error.message = `Threads API resource not found: ${apiError.message}`
    }

    if (apiError.code === 100) {
      error.isTransient = false
      error.message = `Threads API invalid parameter: ${apiError.message}`
    }

    if (apiError.code === 2200) {
      error.isTransient = false
      error.message = `Threads API media error: ${apiError.message}`
    }

    if (err.response?.status === 401) {
      error.isTokenExpired = true
      error.isTransient = false
      error.message = error.message || 'Unauthorized — access token is invalid or expired.'
    }

    if (err.response?.status === 403) {
      error.isTokenExpired = true
      error.isTransient = false
      error.message = error.message || 'Forbidden — access token lacks required permissions.'
    }

    if (err.response?.status >= 500 && err.response?.status < 600) {
      error.isTransient = true
      error.message = `Threads API server error (HTTP ${err.response.status}): ${apiError.message || err.message}`
    }
  } else if (err.response?.status) {
    const httpStatus = err.response.status
    if (httpStatus === 401) {
      error.isTokenExpired = true
      error.isTransient = false
      error.message = 'HTTP 401 Unauthorized — access token is invalid or expired.'
    }
    if (httpStatus >= 500 && httpStatus < 600) {
      error.isTransient = true
      error.message = `Threads API server error (HTTP ${httpStatus}): ${err.message}`
    }
  }

  return error
}
