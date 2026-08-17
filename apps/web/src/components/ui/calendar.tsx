"use client"

import * as React from "react"
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { DayButton, DayPicker, getDefaultClassNames } from "react-day-picker"

import { cn } from "@/lib/utils"
import { Button, buttonVariants } from "@/components/ui/button"

export type CalendarProps = React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>["variant"]
  /** Render konten kecil di pojok sel tanggal (mis. count post). */
  dayBadge?: (day: Date, modifiers: Record<string, boolean>) => React.ReactNode
}

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  buttonVariant = "ghost",
  dayBadge,
  formatters,
  components,
  ...props
}: CalendarProps) {
  const defaultClassNames = getDefaultClassNames()

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("p-3", className)}
      captionLayout={captionLayout}
      formatters={{
        formatMonthDropdown: (date) =>
          date.toLocaleString("id-ID", { month: "long" }),
        formatCaption: (date) =>
          date.toLocaleDateString("id-ID", { month: "long", year: "numeric" }),
        ...formatters,
      }}
      classNames={{
        root: cn(defaultClassNames.root),
        months: cn(
          "relative flex flex-col gap-3",
          defaultClassNames.months,
        ),
        month: cn("flex w-full flex-col gap-3", defaultClassNames.month),
        nav: cn(
          "absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1",
          defaultClassNames.nav,
        ),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant, size: "icon" }),
          "h-8 w-8 p-0 aria-disabled:opacity-50",
          defaultClassNames.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant, size: "icon" }),
          "h-8 w-8 p-0 aria-disabled:opacity-50",
          defaultClassNames.button_next,
        ),
        month_caption: cn(
          "flex h-8 w-full items-center justify-center px-10",
          defaultClassNames.month_caption,
        ),
        caption_label: cn(
          "select-none text-sm font-semibold capitalize tracking-tight",
          defaultClassNames.caption_label,
        ),
        dropdowns: cn(
          "flex h-8 w-full items-center justify-center gap-2 text-sm font-medium",
          defaultClassNames.dropdowns,
        ),
        dropdown_root: cn(
          "has-focus:border-surface-400 border-surface-300 dark:border-surface-700 shadow-xs relative min-w-[4.5rem] rounded-md border px-2 py-1 has-focus:ring-3 has-focus:ring-primary-500/50",
          defaultClassNames.dropdown_root,
        ),
        dropdown: cn(
          "absolute inset-0 opacity-0",
          defaultClassNames.dropdown,
        ),
        month_grid: cn(
          "w-full border-collapse table-fixed",
          defaultClassNames.month_grid,
        ),
        weekdays: cn(defaultClassNames.weekdays),
        weekday: cn(
          "text-surface-500 dark:text-surface-400 h-9 w-9 select-none p-0 text-center text-[0.8rem] font-normal",
          defaultClassNames.weekday,
        ),
        week: cn(defaultClassNames.week),
        day: cn(
          "relative h-9 w-9 p-0 text-center",
          defaultClassNames.day,
        ),
        range_start: cn("rounded-s-md", defaultClassNames.range_start),
        range_middle: cn("rounded-none", defaultClassNames.range_middle),
        range_end: cn("rounded-e-md", defaultClassNames.range_end),
        today: cn(
          "bg-surface-100 dark:bg-surface-800 rounded-md",
          defaultClassNames.today,
        ),
        outside: cn(
          "text-surface-400 dark:text-surface-600 opacity-50",
          defaultClassNames.outside,
        ),
        disabled: cn(
          "text-surface-400 dark:text-surface-600 opacity-50",
          defaultClassNames.disabled,
        ),
        hidden: cn("invisible", defaultClassNames.hidden),
        ...classNames,
      }}
      components={{
        Chevron: ({ className, orientation, ...props }) => {
          if (orientation === "left") {
            return (
              <ChevronLeft
                className={cn("size-4 shrink-0", className)}
                {...props}
              />
            )
          }
          if (orientation === "right") {
            return (
              <ChevronRight
                className={cn("size-4 shrink-0", className)}
                {...props}
              />
            )
          }
          return (
            <ChevronDown
              className={cn("size-4 shrink-0", className)}
              {...props}
            />
          )
        },
        DayButton: (props) => <CalendarDayButton dayBadge={dayBadge} {...props} />,
        ...components,
      }}
      {...props}
    />
  )
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  dayBadge,
  children,
  ...props
}: React.ComponentProps<typeof DayButton> & {
  dayBadge?: (day: Date, modifiers: Record<string, boolean>) => React.ReactNode
}) {
  const ref = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus()
  }, [modifiers.focused])

  const isSingleSelected =
    modifiers.selected &&
    !modifiers.range_start &&
    !modifiers.range_end &&
    !modifiers.range_middle

  const badge = dayBadge?.(day.date, modifiers)

  return (
    <Button
      ref={ref}
      variant="ghost"
      size="icon"
      data-day={day.date.toISOString()}
      data-selected-single={isSingleSelected || undefined}
      data-range-start={modifiers.range_start || undefined}
      data-range-end={modifiers.range_end || undefined}
      data-range-middle={modifiers.range_middle || undefined}
      className={cn(
        "relative h-9 w-9 p-0 text-sm font-normal",
        "data-[selected-single=true]:bg-primary-600 data-[selected-single=true]:text-white data-[selected-single=true]:hover:bg-primary-700",
        "data-[range-start=true]:bg-primary-600 data-[range-start=true]:text-white",
        "data-[range-end=true]:bg-primary-600 data-[range-end=true]:text-white",
        "data-[range-middle=true]:bg-surface-100 dark:data-[range-middle=true]:bg-surface-800",
        modifiers.today &&
          !modifiers.selected &&
          "bg-surface-100 dark:bg-surface-800",
        modifiers.outside && "text-surface-400 dark:text-surface-600 opacity-50",
        modifiers.disabled && "text-surface-400 dark:text-surface-600 opacity-50",
        "hover:bg-surface-100 dark:hover:bg-surface-800",
        className,
      )}
      {...props}
    >
      {children}
      {badge != null && (
        <span className="pointer-events-none absolute bottom-0.5 right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary-500 px-0.5 text-[9px] font-semibold leading-none text-white dark:bg-primary-400 dark:text-primary-950">
          {badge}
        </span>
      )}
    </Button>
  )
}

Calendar.displayName = "Calendar"

export { Calendar }
