"use client"

import { useEffect } from "react"

type ShortcutKey = "Enter" | "k" | "Escape"
type Modifier = "metaKey" | "ctrlKey"

interface ShortcutConfig {
  key: ShortcutKey
  modifier?: Modifier
  handler: (e: KeyboardEvent) => void
  enabled?: boolean
}

export function useKeyboardShortcut({
  key,
  modifier,
  handler,
  enabled = true,
}: ShortcutConfig) {
  useEffect(() => {
    if (!enabled) return

    const listener = (e: KeyboardEvent) => {
      if (modifier && !e[modifier]) return
      if (e.key === key) {
        e.preventDefault()
        handler(e)
      }
    }

    window.addEventListener("keydown", listener)
    return () => window.removeEventListener("keydown", listener)
  }, [key, modifier, handler, enabled])
}
