import { describe, it, expect } from "@jest/globals"
import { isAuctionListing } from "../helper/isAuctionListing.js"

describe("isAuctionListing", () => {
  it.each(["Auction", "AUCTION", "auction", "Auction - Guide $900,000", "Contact agent, auction on 12 December"])(
    "says yes to the price %j",
    (displayPrice) => {
      expect(isAuctionListing(displayPrice)).toBe(true)
    },
  )

  it.each(["$650,000", "Price withheld", "Offers over $800,000", "Contact agent", ""])(
    "says no to the price %j",
    (displayPrice) => {
      expect(isAuctionListing(displayPrice)).toBe(false)
    },
  )
})
