import { agentAccessService } from "./agentAccess.service.js"
import { agentAnalyticsRepository } from "../repositories/agentAnalytics.repository.js"
import { propertyInterestRepository } from "../repositories/propertyInterest.repository.js"
import { AppError } from "../lib/AppError.js"
import { periodStart } from "../helper/analyticsPeriod.js"
import { buildTrend } from "../helper/analyticsTrend.js"
import { toAnalytics } from "../mappers/agentAnalyticsMapper.js"
import { AGENT_ERROR_TRACKED_NOT_FOUND } from "../constants/agentProperty.js"
import { ANALYTICS_GRANULARITY, type AnalyticsPeriod } from "../constants/agentAnalytics.js"

export const agentAnalyticsService = {
  // The figures of one tracked property of the agent. The data source is not asked: everything is read from
  // the database, so opening the dashboard costs no external call.
  get: async (userId: number, trackedId: number, period: AnalyticsPeriod, now: Date = new Date()) => {
    const agentId = await agentAccessService.requireAgentId(userId)

    const tracked = await agentAnalyticsRepository.findTracked(agentId, trackedId)

    // "Does not exist" and "belongs to another agent" look the same on purpose, so the ids of other agents
    // cannot be probed
    if (!tracked) {
      throw new AppError(AGENT_ERROR_TRACKED_NOT_FOUND, 404)
    }

    const propertyId = tracked.property_id
    const from = periodStart(period, now)

    // The all time figures are the ones of the watchlist (the same queries), so the two never disagree
    const [
      savesInPeriod,
      interestInPeriod,
      savesAllTime,
      interestAllTime,
      upcoming,
      history,
      saveMoments,
      entryMoments,
    ] =
      await Promise.all([
        agentAnalyticsRepository.countSaves(propertyId, from, now),
        agentAnalyticsRepository.countInterestedUsers(propertyId, from, now),
        propertyInterestRepository.saveCounts([propertyId]),
        propertyInterestRepository.interestCounts([propertyId]),
        agentAnalyticsRepository.upcomingOpenHouses(propertyId, now),
        agentAnalyticsRepository.finishedOpenHouses(propertyId, from, now),
        agentAnalyticsRepository.saveMoments(propertyId, from, now),
        agentAnalyticsRepository.entryMoments(propertyId, from, now),
      ])

    // One query for the open houses of both lists
    const entryCounts = await agentAnalyticsRepository.entryCounts(
      [...upcoming, ...history].map((row) => row.openhouse_id),
    )

    // The same period cut into weeks or months, for the chart
    const trend = buildTrend({
      from,
      to: now,
      granularity: ANALYTICS_GRANULARITY[period],
      saves: saveMoments,
      entries: entryMoments,
    })

    const analytics = toAnalytics({
      trackedId,
      period,
      from,
      to: now,
      property: tracked.property,
      saves: { inPeriod: savesInPeriod, allTime: savesAllTime.get(propertyId) ?? 0 },
      interest: { inPeriod: interestInPeriod, allTime: interestAllTime.get(propertyId) ?? 0 },
      upcoming,
      history,
      entryCounts,
      trend,
    })

    // A property that cannot be matched to an external listing cannot be shown
    if (!analytics) {
      throw new AppError(AGENT_ERROR_TRACKED_NOT_FOUND, 404)
    }

    return analytics
  },
}
