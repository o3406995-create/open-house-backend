import { describe, it, expect } from "@jest/globals"
import { bucketStart, bucketStarts, nextBucketStart } from "../helper/trendBuckets.js"

const DAY_MS = 24 * 60 * 60 * 1000
const NOW = new Date("2026-11-29T10:00:00.000Z")
const iso = (date: Date) => date.toISOString()

describe("bucketStart: weeks", () => {
  it.each([
    ["a Sunday, the last moment of it", "2026-11-29T23:59:59.999Z", "2026-11-23T00:00:00.000Z"],
    ["a Monday at midnight", "2026-11-23T00:00:00.000Z", "2026-11-23T00:00:00.000Z"],
    ["the last millisecond before that Monday", "2026-11-22T23:59:59.999Z", "2026-11-16T00:00:00.000Z"],
    ["a Wednesday", "2026-11-25T12:00:00.000Z", "2026-11-23T00:00:00.000Z"],
    ["a week that begins in the year before", "2026-01-01T10:00:00.000Z", "2025-12-29T00:00:00.000Z"],
  ])("%s", (_label, date, expected) => {
    expect(iso(bucketStart(new Date(date), "week"))).toBe(expected)
  })
})

describe("bucketStart: months", () => {
  it.each([
    ["the middle of a month", "2026-11-29T10:00:00.000Z", "2026-11-01T00:00:00.000Z"],
    ["the last millisecond of a year", "2026-12-31T23:59:59.999Z", "2026-12-01T00:00:00.000Z"],
    ["the first moment of a year", "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z"],
  ])("%s", (_label, date, expected) => {
    expect(iso(bucketStart(new Date(date), "month"))).toBe(expected)
  })
})

describe("nextBucketStart", () => {
  it.each([
    ["week", "2026-11-23T00:00:00.000Z", "2026-11-30T00:00:00.000Z"],
    ["week", "2026-12-28T00:00:00.000Z", "2027-01-04T00:00:00.000Z"],
    ["month", "2026-11-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
    ["month", "2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"],
  ] as const)("the %s after %s begins on %s", (granularity, start, expected) => {
    expect(iso(nextBucketStart(new Date(start), granularity))).toBe(expected)
  })
})

describe("bucketStarts", () => {
  it.each([
    ["3m", "2026-08-29T10:00:00.000Z", "week", 14, "2026-08-24T00:00:00.000Z", "2026-11-23T00:00:00.000Z"],
    ["6m", "2026-05-29T10:00:00.000Z", "week", 27, "2026-05-25T00:00:00.000Z", "2026-11-23T00:00:00.000Z"],
    ["1y", "2025-11-29T10:00:00.000Z", "month", 13, "2025-11-01T00:00:00.000Z", "2026-11-01T00:00:00.000Z"],
  ] as const)("for %s there are the right number of buckets, from the first to the last", (_period, from, granularity, count, first, last) => {
    const starts = bucketStarts(new Date(from), NOW, granularity)

    expect(starts).toHaveLength(count)
    expect(iso(starts[0] as Date)).toBe(first)
    expect(iso(starts[starts.length - 1] as Date)).toBe(last)
  })

  it("has the weeks seven days apart, none left out", () => {
    const starts = bucketStarts(new Date("2026-05-29T10:00:00.000Z"), NOW, "week")
    const gaps = starts.slice(1).map((start, index) => (start.getTime() - (starts[index] as Date).getTime()) / DAY_MS)

    expect(new Set(gaps)).toEqual(new Set([7]))
  })

  it("has a bucket for every month, each beginning on the first", () => {
    const starts = bucketStarts(new Date("2025-11-29T10:00:00.000Z"), NOW, "month")

    expect(starts.map((start) => start.getUTCDate())).toEqual(Array(13).fill(1))
    expect(starts.map((start) => start.getUTCMonth())).toEqual([10, 11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it("has one bucket when the period lies inside one week", () => {
    expect(bucketStarts(new Date("2026-11-24T10:00:00.000Z"), NOW, "week")).toHaveLength(1)
  })

  it("has that Monday as the last bucket when the period ends on it at midnight", () => {
    const starts = bucketStarts(new Date("2026-11-10T10:00:00.000Z"), new Date("2026-11-23T00:00:00.000Z"), "week")

    expect(starts.map(iso)).toEqual([
      "2026-11-09T00:00:00.000Z",
      "2026-11-16T00:00:00.000Z",
      "2026-11-23T00:00:00.000Z",
    ])
  })

  it("does not change the dates that it was given", () => {
    const from = new Date("2026-05-29T10:00:00.000Z")
    const to = new Date("2026-11-29T10:00:00.000Z")

    bucketStarts(from, to, "week")

    expect([iso(from), iso(to)]).toEqual(["2026-05-29T10:00:00.000Z", "2026-11-29T10:00:00.000Z"])
  })
})
