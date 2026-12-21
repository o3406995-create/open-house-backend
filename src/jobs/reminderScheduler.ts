import { scheduleReminderService } from "../services/scheduleReminder.service.js"
import {
  IN_PROCESS_REMINDERS_ENV,
  REMINDERS_FIRST_RUN_DELAY_MS,
  REMINDERS_INTERVAL_MS,
} from "../constants/jobs.js"

// Writes the reminders now. Both kinds are asked for even when one fails. A reminder is never written twice,
// so running this as often as needed is safe. It never throws: a failure is logged and the next run tries again.
export async function runReminders(now: Date = new Date()): Promise<void> {
  const [evening, morning] = await Promise.allSettled([
    scheduleReminderService.generate(now),
    scheduleReminderService.generateMorning(now),
  ])

  for (const result of [evening, morning]) {
    if (result.status === "rejected") {
      const reason = result.reason
      console.error("schedule reminders failed:", reason instanceof Error ? reason.message : "unknown error")
    }
  }
}

export function remindersInProcessEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[IN_PROCESS_REMINDERS_ENV] === "true"
}

// Starts the hourly run. Returns a function that stops it. A run that is still going when the next one is due
// makes that one wait for the next hour. The timers do not keep the process alive.
export function startReminderScheduler(): () => void {
  let running = false

  const tick = async () => {
    if (running) return
    running = true
    try {
      await runReminders()
    } finally {
      running = false
    }
  }

  const first = setTimeout(() => void tick(), REMINDERS_FIRST_RUN_DELAY_MS)
  const every = setInterval(() => void tick(), REMINDERS_INTERVAL_MS)
  first.unref()
  every.unref()

  return () => {
    clearTimeout(first)
    clearInterval(every)
  }
}
