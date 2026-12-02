// The entries of an object that have a value. A field that is left out (undefined) is not written, while null, false, 0
// and an empty text are values: they are written.
export function given<T extends Record<string, unknown>>(values: T): { [K in keyof T]?: Exclude<T[K], undefined> } {
  const result: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) result[key] = value
  }

  return result as { [K in keyof T]?: Exclude<T[K], undefined> }
}
