import {
  ANALYTICS_PERIOD_MONTHS,
  ANALYTICS_PERIODS,
  type AnalyticsPeriod,
} from "../constants/agentAnalytics.js"

export function isAnalyticsPeriod(value: string): value is AnalyticsPeriod {
  return (ANALYTICS_PERIODS as readonly string[]).includes(value)
}

// The start of a period: the same day and time of day, that many months back, in UTC. A day that the month
// does not have (31 May, three months back) becomes the last day of that month.
export function periodStart(period: AnalyticsPeriod, now: Date): Date {
  const start = new Date(now.getTime())
  const day = start.getUTCDate()

  start.setUTCDate(1)
  start.setUTCMonth(start.getUTCMonth() - ANALYTICS_PERIOD_MONTHS[period])

  const lastDay = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()
  start.setUTCDate(Math.min(day, lastDay))

  return start
}
