import { describe, it, expect } from "@jest/globals"
import { createRateLimiter } from "../helper/rateLimiter.js"

describe("createRateLimiter", () => {
  it("allows the most that is given, and then refuses", () => {
    const limiter = createRateLimiter(3, 1000, () => 0)

    expect([limiter.take(), limiter.take(), limiter.take(), limiter.take()]).toEqual([true, true, true, false])
  })

  it("allows again when the uses have left the window", () => {
    let now = 0
    const limiter = createRateLimiter(2, 1000, () => now)

    limiter.take()
    now = 500
    limiter.take()
    now = 999
    expect(limiter.take()).toBe(false)

    now = 1000 // the first use is a whole window old
    expect(limiter.take()).toBe(true)
    expect(limiter.take()).toBe(false)
  })

  it("does not count a refused use", () => {
    let now = 0
    const limiter = createRateLimiter(1, 1000, () => now)

    limiter.take()
    now = 900
    limiter.take()
    limiter.take()

    now = 1000
    expect(limiter.take()).toBe(true)
  })

  it("keeps a count for each limiter", () => {
    const one = createRateLimiter(1, 1000, () => 0)
    const other = createRateLimiter(1, 1000, () => 0)

    expect(one.take()).toBe(true)
    expect(other.take()).toBe(true)
  })
})
