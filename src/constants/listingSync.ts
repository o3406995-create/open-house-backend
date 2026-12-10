// A listing that the data source no longer returns: the snapshot stays, marked as off the market
export const PROPERTY_STATUS_OFF_MARKET = "OFF_MARKET" as const

// The most listings that one run looks at. The ones that were looked at longest ago come first, so a
// run that cannot reach them all continues where the last one stopped.
export const SYNC_PROPERTY_LIMIT = 500

// Parallel calls to the data source (Domain limits how fast it can be asked)
export const SYNC_CONCURRENCY = 5

// A run that fails this many times in a row is stopped: the data source is most likely down or limiting
// the requests, and asking more only makes that worse. The rest is done by the next run.
export const SYNC_MAX_FAILURES = 10
