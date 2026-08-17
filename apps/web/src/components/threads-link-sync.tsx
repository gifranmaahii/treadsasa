"use client"

import { useEffect } from "react"
import { useSession } from "next-auth/react"
import { setApiAccessToken } from "@/lib/api-client"

/** Keeps axios Authorization header in sync with NextAuth session.apiToken.
 *  OAuth bridge (linkAccount) now happens server-side via Nest callback.
 *  See: apps/api/src/modules/auth/auth.controller.ts #callback */
export function ThreadsLinkSync() {
  const { data: session, status } = useSession()

  useEffect(() => {
    if (status === "loading") return
    setApiAccessToken(session?.apiToken ?? null)
  }, [session?.apiToken, status])

  return null
}
