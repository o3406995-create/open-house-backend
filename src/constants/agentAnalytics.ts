export const ANALYTICS_PERIODS = ["3m", "6m", "1y"] as const
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number]

export const ANALYTICS_DEFAULT_PERIOD: AnalyticsPeriod = "6m"

// How many months back each period reaches
export const ANALYTICS_PERIOD_MONTHS: Record<AnalyticsPeriod, number> = { "3m": 3, "6m": 6, "1y": 12 }

export const ANALYTICS_ERROR_PERIOD = `period must be one of ${ANALYTICS_PERIODS.join(", ")}`

// Said in the answer itself, so that nobody who shows the figures can leave it out
export const ANALYTICS_BASIS =
  "Open House platform activity, not total market demand. Based on the records that still exist."

// The open houses of one property that are still to come, and the ones that are over, are capped
export const ANALYTICS_UPCOMING_LIMIT = 50
export const ANALYTICS_HISTORY_LIMIT = 100

export type TrendGranularity = "week" | "month"

// Three and six months are drawn by week, a year by month: between 13 and 27 points
export const ANALYTICS_GRANULARITY: Record<AnalyticsPeriod, TrendGranularity> = {
  "3m": "week",
  "6m": "week",
  "1y": "month",
}
