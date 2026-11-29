import type { TrendGranularity } from "../constants/agentAnalytics.js"

const DAY_MS = 24 * 60 * 60 * 1000

// Where the week (it begins on Monday) or the month that holds the date begins, in UTC
export function bucketStart(date: Date, granularity: TrendGranularity): Date {
  if (granularity === "month") {
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
  }

  const day = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  // getUTCDay counts from Sunday (0), and the week begins on Monday
  const sinceMonday = (date.getUTCDay() + 6) % 7
  return new Date(day - sinceMonday * DAY_MS)
}

// Where the bucket after the one that begins at start begins
export function nextBucketStart(start: Date, granularity: TrendGranularity): Date {
  if (granularity === "month") {
    return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
  }

  return new Date(start.getTime() + 7 * DAY_MS)
}

// Every bucket that the period touches, the oldest first. A bucket in which nothing happened is still there.
export function bucketStarts(from: Date, to: Date, granularity: TrendGranularity): Date[] {
  const starts: Date[] = []

  for (
    let start = bucketStart(from, granularity);
    start.getTime() <= to.getTime();
    start = nextBucketStart(start, granularity)
  ) {
    starts.push(start)
  }

  return starts
}
