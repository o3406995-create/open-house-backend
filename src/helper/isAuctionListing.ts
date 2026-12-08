// Whether a listing is for auction, by what it shows as its price ("Auction", "Auction - Guide $900,000"). Both data sources
// give a display price, so one rule serves the search of both. A listing that shows a number although it goes to auction is
// not seen by this rule, and a price that only mentions an auction in passing ("Pre-auction offers considered") is taken for one.
export function isAuctionListing(displayPrice: string): boolean {
  return /auction/i.test(displayPrice)
}
