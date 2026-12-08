import { describe, it, expect } from "@jest/globals"
import { toSafeUrl } from "../helper/safeUrl.js"

// What the data source sends is not trusted: a link is only let through when it is https, so that nothing like javascript: or data:
// reaches a page. A link without a host is made whole with the base that is given.
const BASE = "https://www.domain.com.au/"

describe("toSafeUrl: what is let through", () => {
  it.each([
    ["https://example.com/a.jpg", "https://example.com/a.jpg"],
    ["https://example.com", "https://example.com/"],
    ["https://example.com/a b.jpg", "https://example.com/a%20b.jpg"],
  ])("lets %j through as %j", (value, expected) => {
    expect(toSafeUrl(value, BASE)).toBe(expected)
    expect(toSafeUrl(value)).toBe(expected)
  })

  it.each([
    ["/img/a.jpg", "https://www.domain.com.au/img/a.jpg"],
    ["a.jpg", "https://www.domain.com.au/a.jpg"],
  ])("makes the link %j whole with the base", (value, expected) => {
    expect(toSafeUrl(value, BASE)).toBe(expected)
  })
})

describe("toSafeUrl: what is refused", () => {
  it.each([
    "http://example.com/a.jpg",
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:text/html;base64,AAAA",
    "ftp://example.com/a",
    "file:///etc/passwd",
  ])("answers null for %j, with a base and without", (value) => {
    expect(toSafeUrl(value, BASE)).toBeNull()
    expect(toSafeUrl(value)).toBeNull()
  })

  it.each([null, undefined, ""])("answers null for %j, even when there is a base to fall back on", (value) => {
    expect(toSafeUrl(value, BASE)).toBeNull()
    expect(toSafeUrl(value)).toBeNull()
  })

  it.each(["a.jpg", "/img/a.jpg", "not a url"])("answers null for %j when there is no base to make it whole", (value) => {
    expect(toSafeUrl(value)).toBeNull()
  })
})
