"use client"

import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AlertCircle } from "lucide-react"
import Link from "next/link"

function AuthErrorContent() {
  const searchParams = useSearchParams()
  const error = searchParams.get("error")

  return (
    <CardContent className="space-y-4 text-center">
      <p className="text-surface-500">
        {error === "Configuration"
          ? "There is a problem with the server configuration. Please try again."
          : error === "AccessDenied"
            ? "You denied the authorization request."
            : error === "OAuthAccountNotLinked"
              ? "This account is already linked to another user."
              : `An error occurred: ${error || "Unknown"}`}
      </p>
      <Button asChild variant="default" className="w-full">
        <Link href="/login">Try Again</Link>
      </Button>
    </CardContent>
  )
}

export default function AuthErrorPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-primary-50 via-white to-primary-50 p-4 dark:from-surface-950 dark:via-surface-900 dark:to-surface-950">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="space-y-1 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-red-100 shadow-lg">
            <AlertCircle className="h-8 w-8 text-red-600" />
          </div>
          <CardTitle className="text-2xl font-bold">Authentication Error</CardTitle>
          <CardDescription className="text-surface-500">
            Something went wrong during authentication.
          </CardDescription>
        </CardHeader>
        <Suspense fallback={<CardContent><p className="text-center text-surface-500">Loading...</p></CardContent>}>
          <AuthErrorContent />
        </Suspense>
      </Card>
    </div>
  )
}
