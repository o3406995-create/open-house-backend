import type { TrendGranularity } from "../constants/agentAnalytics.js"
import { bucketStart, bucketStarts } from "./trendBuckets.js"

// When a user added an open house to My Open Houses. The id of the user is used here and only here, to count
// each user once in a bucket: it never leaves this file.
export interface TrendEntry {
  userId: number
  at: Date
}

export interface TrendInput {
  from: Date
  to: Date
  granularity: TrendGranularity
  // The moment of each save. A user saves a property once, so a moment is a user.
  saves: Date[]
  entries: TrendEntry[]
}

export interface TrendBucket {
  start: Date
  // The first bucket when the period begins inside it, and the last one, which is still going on
  partial: boolean
  saves: number
  openHouseInterest: number
}

// The figures of a period, bucket by bucket, for a chart: how many saves, and how many different users added
// an open house, in each week or month. A bucket in which nothing happened is there with 0. A user who added
// open houses in two buckets counts in both, so the numbers of the interest do not add up to the number of
// users; the saves do.
export function buildTrend({ from, to, granularity, saves, entries }: TrendInput) {
  const starts = bucketStarts(from, to, granularity)
  const slotOf = new Map(starts.map((start, index) => [start.getTime(), index]))

  const saveCounts = starts.map(() => 0)
  const users = starts.map(() => new Set<number>())

  // A moment before the period is not counted, and neither is one that falls in no bucket
  const slot = (at: Date) =>
    at.getTime() < from.getTime() ? undefined : slotOf.get(bucketStart(at, granularity).getTime())

  for (const at of saves) {
    const index = slot(at)
    if (index !== undefined) saveCounts[index] = (saveCounts[index] ?? 0) + 1
  }

  for (const { userId, at } of entries) {
    const index = slot(at)
    if (index !== undefined) users[index]?.add(userId)
  }

  const buckets: TrendBucket[] = starts.map((start, index) => ({
    start,
    partial: index === starts.length - 1 || start.getTime() < from.getTime(),
    saves: saveCounts[index] ?? 0,
    openHouseInterest: users[index]?.size ?? 0,
  }))

  return { granularity, buckets }
}
