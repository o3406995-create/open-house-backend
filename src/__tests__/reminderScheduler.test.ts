import { describe, it, expect, jest, beforeAll, beforeEach, afterEach } from "@jest/globals"

// The service is replaced with a fake, so these tests only cover the schedule: when it runs, that a failure does
// not stop it, and that two runs never overlap. The scheduler is loaded AFTER the fake is registered.
const mockGenerate = jest.fn<(now?: Date) => Promise<unknown>>()
const mockGenerateMorning = jest.fn<(now?: Date) => Promise<unknown>>()

let scheduler: typeof import("../jobs/reminderScheduler.js")
let constants: typeof import("../constants/jobs.js")

beforeAll(async () => {
  jest.doMock("../services/scheduleReminder.service.js", () => ({
    scheduleReminderService: {
      generate: (now?: Date) => mockGenerate(now),
      generateMorning: (now?: Date) => mockGenerateMorning(now),
    },
  }))
  scheduler = await import("../jobs/reminderScheduler.js")
  constants = await import("../constants/jobs.js")
})

beforeEach(() => {
  jest.useFakeTimers()
  mockGenerate.mockReset().mockResolvedValue({})
  mockGenerateMorning.mockReset().mockResolvedValue({})
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

describe("remindersInProcessEnabled", () => {
  it("is on only for the value true", () => {
    expect(scheduler.remindersInProcessEnabled({ REMINDERS_IN_PROCESS: "true" })).toBe(true)
    expect(scheduler.remindersInProcessEnabled({ REMINDERS_IN_PROCESS: "1" })).toBe(false)
    expect(scheduler.remindersInProcessEnabled({})).toBe(false)
  })
})

describe("runReminders", () => {
  it("asks for both reminders", async () => {
    await scheduler.runReminders(new Date("2026-12-21T10:00:00Z"))

    expect(mockGenerate).toHaveBeenCalledTimes(1)
    expect(mockGenerateMorning).toHaveBeenCalledTimes(1)
  })

  it("asks for the other one when one fails, logs it and does not throw", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => undefined)
    mockGenerate.mockRejectedValue(new Error("database is down"))

    await expect(scheduler.runReminders()).resolves.toBeUndefined()

    expect(mockGenerateMorning).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledWith("schedule reminders failed:", "database is down")
  })
})

describe("startReminderScheduler", () => {
  it("runs soon after the start and then every hour", async () => {
    const stop = scheduler.startReminderScheduler()

    await jest.advanceTimersByTimeAsync(constants.REMINDERS_FIRST_RUN_DELAY_MS)
    expect(mockGenerate).toHaveBeenCalledTimes(1)

    await jest.advanceTimersByTimeAsync(constants.REMINDERS_INTERVAL_MS)
    expect(mockGenerate).toHaveBeenCalledTimes(2)

    stop()
  })

  it("does not start a run while the last one is still going", async () => {
    let finish: () => void = () => undefined
    mockGenerate.mockReturnValue(new Promise((resolve) => { finish = () => resolve({}) }))
    const stop = scheduler.startReminderScheduler()

    await jest.advanceTimersByTimeAsync(constants.REMINDERS_INTERVAL_MS * 2)
    expect(mockGenerate).toHaveBeenCalledTimes(1)

    finish()
    await jest.advanceTimersByTimeAsync(constants.REMINDERS_INTERVAL_MS)
    expect(mockGenerate).toHaveBeenCalledTimes(2)

    stop()
  })

  it("stops when asked", async () => {
    const stop = scheduler.startReminderScheduler()
    stop()

    await jest.advanceTimersByTimeAsync(constants.REMINDERS_INTERVAL_MS * 2)
    expect(mockGenerate).not.toHaveBeenCalled()
  })
})
