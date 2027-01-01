import { describe, it, expect } from "@jest/globals"
import { escapeHtml } from "../helper/escapeHtml.js"

describe("escapeHtml", () => {
  it("turns the characters of markup into text", () => {
    expect(escapeHtml(`<script>alert("x & 'y'")</script>`)).toBe(
      "&lt;script&gt;alert(&quot;x &amp; &#39;y&#39;&quot;)&lt;/script&gt;",
    )
  })

  it("escapes an ampersand once, even when it starts something that looks escaped", () => {
    expect(escapeHtml("&lt;")).toBe("&amp;lt;")
  })

  it("leaves other text, line breaks and other languages as they are", () => {
    expect(escapeHtml("Hello\nWorld 你好")).toBe("Hello\nWorld 你好")
  })
})
