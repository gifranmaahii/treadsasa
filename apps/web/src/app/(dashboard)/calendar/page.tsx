"use client"

import { CalendarView } from "@/components/calendar/calendar-view"

export default function CalendarPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50">
          Calendar
        </h1>
        <p className="text-sm text-surface-500">
          View and manage your scheduled posts
        </p>
      </div>

      <CalendarView />
    </div>
  )
}
