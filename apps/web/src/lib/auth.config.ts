import type { NextAuthConfig } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { SignJWT } from "jose"

function authSecret() {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || ""
}

async function signApiToken(payload: {
  sub: string
  name?: string | null
  email?: string | null
}): Promise<string | undefined> {
  const secret = authSecret()
  if (!secret || !payload.sub) return undefined

  return new SignJWT({
    name: payload.name ?? undefined,
    email: payload.email ?? undefined,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(new TextEncoder().encode(secret))
}

/*
 * Threads OAuth provider removed in Phase 4.
 * OAuth is now handled by Nest directly via GET /auth/threads (Nest API)
 * and the web route handler at /api/auth/threads/callback.
 * See: .opencode/skills/threads-oauth/SKILL.md
 *
 * Retained as reference:
 *   id: "threads", type: "oauth", authorization: { ... }, token: { ... },
 *   userinfo: { ... }, client: { token_endpoint_auth_method: "client_secret_post" },
 *   checks: ["state"], profile(profile) { ... }
 */

export const authConfig: NextAuthConfig = {
  debug: true,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null

        const apiUrl =
          process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"

        try {
          const res = await fetch(`${apiUrl}/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              email: credentials.email,
              password: credentials.password,
            }),
          })

          if (!res.ok) return null

          const user = await res.json()
          return {
            id: user.id,
            email: user.email,
            name: user.name,
          }
        } catch {
          return null
        }
      },
    }),
  ],
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60,
  },
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (trigger === "signIn") {
        token.sub = user.id
      }

      const sub = token.sub
      if (sub) {
        token.apiToken = await signApiToken({
          sub,
          name: token.name as string | undefined,
          email: token.email as string | undefined,
        })
      }

      return token
    },
    async session({ session, token }) {
      session.apiToken = token.apiToken as string | undefined
      session.error = token.error as string | undefined
      if (session.user) {
        const user = session.user as { id?: string; name?: string | null; email?: string | null; image?: string | null }
        user.id = token.sub as string | undefined
        user.name = token.name as string | null | undefined
        user.email = token.email as string | null | undefined
        user.image = token.picture as string | null | undefined
      }
      return session
    },
  },
  pages: {
    signIn: "/login",
    error: "/auth/error",
  },
  trustHost: true,
}
