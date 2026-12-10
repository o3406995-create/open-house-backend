import type { Request, Response, NextFunction } from "express"
import { scheduleReminderService } from "../services/scheduleReminder.service.js"
import { listingSyncService } from "../services/listingSync.service.js"

export const jobsController = {
  // Both reminders are asked for even when one of them fails, so a problem with one does not hold the
  // other back. A failure of either still answers with an error, so the scheduler sees it, and
  // running both again is safe: a reminder is never written twice.
  scheduleReminders: async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [evening, morning] = await Promise.allSettled([
        scheduleReminderService.generate(),
        scheduleReminderService.generateMorning(),
      ])

      if (evening.status === "rejected") throw evening.reason
      if (morning.status === "rejected") throw morning.reason

      return res.status(200).json({ evening: evening.value, morning: morning.value })
    } catch (err) {
      next(err)
    }
  },
  // Reads the listings that somebody cares about again from the data source (see listingSyncService).
  // A failing listing does not fail the run: it is counted, and the next run tries it again.
  syncListings: async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await listingSyncService.run()

      return res.status(200).json(result)
    } catch (err) {
      next(err)
    }
  },
}
