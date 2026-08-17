import { NextRequest, NextResponse } from "next/server"

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code")
  const state = req.nextUrl.searchParams.get("state")

  if (!code || !state) {
    return NextResponse.redirect(new URL("/settings?error=missing_params", req.url))
  }

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1"

  try {
    const res = await fetch(
      `${apiUrl}/auth/threads/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
      { cache: "no-store" },
    )

    if (!res.ok) {
      const body = await res.text().catch(() => "no body")
      console.error(`[OAuth callback] Nest returned ${res.status}: ${body}`)
      return NextResponse.redirect(new URL("/settings?error=oauth_failed", req.url))
    }

    const data = await res.json()

    if (data.redirectUrl) {
      return NextResponse.redirect(new URL(data.redirectUrl))
    }

    return NextResponse.redirect(new URL("/settings?connected=1", req.url))
  } catch (err) {
    console.error(`[OAuth callback] fetch to Nest failed: ${(err as Error).message}`)
    return NextResponse.redirect(new URL("/settings?error=oauth_failed", req.url))
  }
}
