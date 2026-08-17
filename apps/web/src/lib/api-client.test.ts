import type { InternalAxiosRequestConfig } from "axios"
import { afterEach, describe, expect, it } from "vitest"
import { apiClient, setApiAccessToken } from "./api-client"

describe("apiClient auth header", () => {
  afterEach(() => {
    setApiAccessToken(null)
  })

  it("attaches Bearer token from setApiAccessToken", async () => {
    setApiAccessToken("test-jwt-token")

    let seenAuth: string | undefined
    const adapter = async (config: InternalAxiosRequestConfig) => {
      seenAuth = config.headers?.Authorization as string | undefined
      return {
        data: { ok: true },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      }
    }

    await apiClient.get("/probe", { adapter })
    expect(seenAuth).toBe("Bearer test-jwt-token")
  })

  it("omits Authorization when token cleared", async () => {
    setApiAccessToken("x")
    setApiAccessToken(null)

    let seenAuth: string | undefined
    const adapter = async (config: InternalAxiosRequestConfig) => {
      seenAuth = config.headers?.Authorization as string | undefined
      return {
        data: {},
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      }
    }

    await apiClient.get("/probe", { adapter })
    expect(seenAuth).toBeUndefined()
  })
})
