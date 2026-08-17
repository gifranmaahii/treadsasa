"use client"

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { TrendingUp } from "lucide-react"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts"

interface EngagementTrend {
  date: string
  value: number
}

interface EngagementChartProps {
  data?: EngagementTrend[]
  loading?: boolean
  period: "7d" | "30d" | "90d"
  onPeriodChange: (period: "7d" | "30d" | "90d") => void
}

const periods = [
  { label: "7d", value: "7d" },
  { label: "30d", value: "30d" },
  { label: "90d", value: "90d" },
]

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload?.length) {
    return (
      <div className="rounded-lg border border-surface-200 bg-white p-3 shadow-lg dark:border-surface-800 dark:bg-surface-900">
        <p className="text-xs text-surface-500">{label}</p>
        <p className="text-sm font-bold text-primary-600">
          {payload[0].value?.toLocaleString()}
        </p>
      </div>
    )
  }
  return null
}

export function EngagementChart({ data, loading, period, onPeriodChange }: EngagementChartProps) {

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-60" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[300px] w-full rounded-lg" />
        </CardContent>
      </Card>
    )
  }

  const chartData = data ?? []

  if (chartData.length < 2) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Engagement Trend</CardTitle>
          <CardDescription>
            Impressions over time
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-[300px] w-full items-center justify-center rounded-lg border border-dashed border-surface-300 dark:border-surface-700">
            <div className="text-center">
              <TrendingUp className="mx-auto h-10 w-10 text-surface-300 dark:text-surface-600" />
              <p className="mt-3 text-sm font-medium text-surface-500">
                Collecting data...
              </p>
              <p className="mt-1 text-xs text-surface-400">
                Check back in 1-2 days once more data is available
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Engagement Trend</CardTitle>
          <CardDescription>
            Impressions over time
          </CardDescription>
        </div>
        <div className="flex gap-1 rounded-lg bg-surface-100 p-1 dark:bg-surface-800">
          {periods.map((item) => (
            <Button
              key={item.value}
              variant="ghost"
              size="sm"
              className={cn(
                "h-7 px-2.5 text-xs",
                period === item.value &&
                  "bg-white text-surface-900 shadow-sm dark:bg-surface-700 dark:text-surface-50",
              )}
              onClick={() => onPeriodChange(item.value as "7d" | "30d" | "90d")}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={chartData}
              margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="currentColor"
                className="stroke-surface-200 dark:stroke-surface-800"
                vertical={false}
              />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 12 }}
                tickLine={false}
                axisLine={false}
                className="text-surface-400"
              />
              <YAxis
                tick={{ fontSize: 12 }}
                tickLine={false}
                axisLine={false}
                className="text-surface-400"
              />
              <Tooltip content={<CustomTooltip />} />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--primary-600)"
                strokeWidth={2}
                dot={false}
                activeDot={{
                  r: 6,
                  fill: "var(--primary-600)",
                  stroke: "var(--surface-50)",
                  strokeWidth: 2,
                }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
