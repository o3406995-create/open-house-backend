import { listingSyncRepository } from "../repositories/listingSync.repository.js"
import { propertyService } from "./property.service.js"
import { toPropertyRecord } from "../mappers/propertyRecordMapper.js"
import { mapWithConcurrency } from "../helper/concurrency.js"
import { SYNC_CONCURRENCY, SYNC_MAX_FAILURES, SYNC_PROPERTY_LIMIT } from "../constants/listingSync.js"

export interface ListingSyncResult {
  // Listings that were asked of the data source
  checked: number
  // Of those, the ones the data source still has (their snapshot was written again)
  refreshed: number
  // Of those, the ones the data source no longer has (marked off the market)
  removed: number
  // Open houses that were marked as cancelled, in both cases
  openHousesCancelled: number
  // Listings that could not be checked (the data source failed): nothing was changed for them
  failed: number
  // True when the run was stopped because too many calls in a row failed; the next run goes on
  stopped: boolean
}

export const listingSyncService = {
  // Keeps the stored listings in step with the data source, without anybody asking for them: it looks at
  // the listings that somebody cares about (saved, added to My Open Houses or followed by an agent) and
  // reads each one again. What the data source says is written to the snapshot; a listing that it no
  // longer has is marked off the market; an open house that is still to come and is no longer listed is
  // cancelled. New open houses, and open houses with another time or state, are recorded by the same
  // read that a user's request makes (see propertyService.findById), so the people who saved the
  // property are told about new ones exactly as when it is read on request. Nobody is told about
  // a cancellation. A failing listing is skipped and the others go on. It can run as often as it likes.
  run: async (now: Date = new Date()): Promise<ListingSyncResult> => {
    const source = propertyService.getActiveSource()
    const watched = await listingSyncRepository.findWatched(source, SYNC_PROPERTY_LIMIT)
    const result: ListingSyncResult = {
      checked: 0,
      refreshed: 0,
      removed: 0,
      openHousesCancelled: 0,
      failed: 0,
      stopped: false,
    }

    let failuresInARow = 0

    await mapWithConcurrency(watched, SYNC_CONCURRENCY, async (item) => {
      if (result.stopped || item.external_id === null) return

      result.checked += 1

      try {
        const live = await propertyService.findById(item.external_id)

        if (live) {
          const cancelled = await listingSyncRepository.refresh(
            item.property_id,
            toPropertyRecord(live),
            live.openHouses.map((openHouse) => openHouse.externalId),
            now,
          )
          result.refreshed += 1
          result.openHousesCancelled += cancelled
        } else {
          result.openHousesCancelled += await listingSyncRepository.markOffMarket(item.property_id, now)
          result.removed += 1
        }
        failuresInARow = 0
      } catch (err) {
        result.failed += 1
        failuresInARow += 1
        console.error(`Could not sync the listing ${item.external_id}:`, err)
        if (failuresInARow >= SYNC_MAX_FAILURES) result.stopped = true

        // Only the order of the next run is changed (see listingSyncRepository.touch); a failure here is no news
        await listingSyncRepository.touch(item.property_id, now).catch(() => undefined)
      }
    })

    console.info("sync listings", JSON.stringify({ source, watched: watched.length, ...result }))
    return result
  },
}
