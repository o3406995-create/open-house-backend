export interface RateLimiter {
  // Counts one use and says whether it is allowed: false when the most in the window is used already
  take(): boolean
}

// At most `max` uses in any window of `windowMs`. It keeps the moments of the uses that are still inside the window, in
// memory. The clock can be given, so that a test does not have to wait.
export function createRateLimiter(max: number, windowMs: number, now: () => number = Date.now): RateLimiter {
  let moments: number[] = []

  return {
    take() {
      const current = now()
      moments = moments.filter((moment) => current - moment < windowMs)
      if (moments.length >= max) return false

      moments.push(current)
      return true
    },
  }
}
