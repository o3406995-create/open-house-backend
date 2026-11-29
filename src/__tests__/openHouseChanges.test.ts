import { describe, it, expect } from "@jest/globals"
import { isChanged, type StoredOpenHouse } from "../helper/openHouseChanges.js"
import type { OpenHouseDTO } from "../types/property.js"

const START = new Date("2026-11-29T00:00:00.000Z")
const END = new Date("2026-11-29T00:30:00.000Z")

const stored = (overrides: Partial<StoredOpenHouse> = {}): StoredOpenHouse => ({
  external_id: "mock-1-0",
  start_datetime: START,
  end_datetime: END,
  status: "SCHEDULED",
  ...overrides,
})

const listed = (overrides: Partial<OpenHouseDTO> = {}): OpenHouseDTO => ({
  externalId: "mock-1-0",
  startDatetime: START,
  endDatetime: END,
  status: "SCHEDULED",
  ...overrides,
})

describe("isChanged", () => {
  it("is false when the time and the state are the same", () => {
    expect(isChanged(stored(), listed())).toBe(false)
  })

  it("is false for dates that are other objects of the same moment", () => {
    const sameMoments = listed({
      startDatetime: new Date(START.getTime()),
      endDatetime: new Date(END.getTime()),
    })

    expect(isChanged(stored(), sameMoments)).toBe(false)
  })

  it("is true when the start is another, even by one millisecond", () => {
    expect(isChanged(stored(), listed({ startDatetime: new Date(START.getTime() + 1) }))).toBe(true)
  })

  it("is true when the end is another", () => {
    expect(isChanged(stored(), listed({ endDatetime: new Date(END.getTime() + 60 * 60 * 1000) }))).toBe(true)
  })

  it.each(["CANCELLED", "COMPLETED"] as const)("is true when it was scheduled and is now %s", (status) => {
    expect(isChanged(stored(), listed({ status }))).toBe(true)
  })

  it("is true when it was cancelled and is scheduled again", () => {
    expect(isChanged(stored({ status: "CANCELLED" }), listed())).toBe(true)
  })

  it("does not look at the id: matching the two is the job of the caller", () => {
    expect(isChanged(stored({ external_id: "other" }), listed())).toBe(false)
  })
})
