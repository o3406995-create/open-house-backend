import type { OpenHouseDTO } from "../types/property.js"
import { snapshotToSummary, type PropertySnapshot } from "./savedSnapshotMapper.js"
import { ANALYTICS_BASIS, type AnalyticsPeriod, type TrendGranularity } from "../constants/agentAnalytics.js"
import type { TrendBucket } from "../helper/analyticsTrend.js"

// An open house as the repository reads it
export interface AnalyticsOpenHouseRow {
  openhouse_id: number
  external_id: string | null
  start_datetime: Date
  end_datetime: Date
  status: OpenHouseDTO["status"]
}

interface Figure {
  inPeriod: number
  allTime: number
}

export interface AnalyticsInput {
  trackedId: number
  period: AnalyticsPeriod
  from: Date
  to: Date
  // The property that holds the stored snapshot
  property: PropertySnapshot
  saves: Figure
  interest: Figure
  upcoming: AnalyticsOpenHouseRow[]
  history: AnalyticsOpenHouseRow[]
  // How many users added each open house to My Open Houses, by the id of the open house
  entryCounts: Map<number, number>
  // The same period cut into weeks or months
  trend: { granularity: TrendGranularity; buckets: TrendBucket[] }
}

// Null for an open house that has no id at the data source
export function toAnalyticsOpenHouse(row: AnalyticsOpenHouseRow, interestCount: number) {
  if (row.external_id === null) return null

  return {
    externalId: row.external_id,
    startDatetime: row.start_datetime,
    endDatetime: row.end_datetime,
    status: row.status,
    interestCount,
  }
}

// Built field by field on purpose: only these fields may leave, and none of them is about a person.
// Null for a property that cannot be matched to an external listing.
export function toAnalytics(input: AnalyticsInput) {
  const property = snapshotToSummary(input.property)
  if (!property) return null

  const openHouses = (rows: AnalyticsOpenHouseRow[]) =>
    rows.flatMap((row) => toAnalyticsOpenHouse(row, input.entryCounts.get(row.openhouse_id) ?? 0) ?? [])

  return {
    trackedId: input.trackedId,
    period: input.period,
    from: input.from,
    to: input.to,
    basis: ANALYTICS_BASIS,
    property,
    saves: { inPeriod: input.saves.inPeriod, allTime: input.saves.allTime },
    openHouseInterest: { inPeriod: input.interest.inPeriod, allTime: input.interest.allTime },
    upcoming: openHouses(input.upcoming),
    history: openHouses(input.history),
    // Built field by field as well: nothing but these fields leaves, whatever a bucket carries
    trend: {
      granularity: input.trend.granularity,
      buckets: input.trend.buckets.map((bucket) => ({
        start: bucket.start,
        partial: bucket.partial,
        saves: bucket.saves,
        openHouseInterest: bucket.openHouseInterest,
      })),
    },
  }
}

export type AgentAnalytics = NonNullable<ReturnType<typeof toAnalytics>>
