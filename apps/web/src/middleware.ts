import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { getToken } from "next-auth/jwt"

const publicPaths = ["/login", "/register", "/auth/error", "/api/auth"]

// Nama cookie sesi Auth.js v5 (next-auth 5 beta) — dengan/tanpa prefix `__Secure-`
// tergantung secure cookies. Tunnel sering meng-terminate TLS → server lihat HTTP →
// cookie diset TANPA `__Secure-`. Jangan hardcode: baca dari cookie yang benar-benar ada.
const SESSION_COOKIES = [
  "__Secure-authjs.session-token",
  "authjs.session-token",
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
] as const

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (publicPaths.some((p) => pathname.startsWith(p))) {
    return NextResponse.next()
  }

  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  // Coba SEMUA cookie sesi yang hadir, pakai yang pertama LOLOS verifikasi.
  // (Cookie `__Secure-` basi dari sesi https lama bisa hadir + invalid → jangan
  // menghalangi `authjs.session-token` yang valid.)
  const present = SESSION_COOKIES.filter((name) => req.cookies.has(name))
  let token: unknown = null
  let tried: string[] = []
  for (const name of present) {
    tried.push(name)
    const t = await getToken({
      req,
      secret,
      secureCookie: name.startsWith("__Secure-"),
      cookieName: name,
    })
    if (t) {
      token = t
      break
    }
  }

  if (!token && process.env.NODE_ENV !== "production") {
    // Debug: cookie mana yang hadir & sudah dicoba (bantu diagnosa refresh→/login)
    console.log(
      `[middleware] no session token on ${pathname}; cookies present: ${
        present.length ? present.join(", ") : "none"
      }; tried: ${tried.join(", ") || "none"}`,
    )
  }

  if (!token && pathname.startsWith("/dashboard")) {
    const login = new URL("/login", req.url)
    login.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(login)
  }

  if (!token && ["/content", "/calendar", "/media", "/settings"].some((p) =>
    pathname.startsWith(p),
  )) {
    const login = new URL("/login", req.url)
    login.searchParams.set("callbackUrl", pathname)
    return NextResponse.redirect(login)
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/content/:path*",
    "/calendar/:path*",
    "/media/:path*",
    "/settings/:path*",
  ],
}
