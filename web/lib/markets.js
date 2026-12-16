// Which shops a market prices against, and which of a component's listings belong to it.
//
// The catalogue is one pool of components; each listing inside it carries the `market` it
// was scraped for (lowercase code) and its `currency`. A build for Jakarta must only use
// listings bought in Jakarta, and must price them there — the global cheapest listing is a
// Finnish one as soon as more than one market is in the catalogue.
//
// Older listings have no `market` tag at all. They are treated as the default market (fi),
// the only market that existed before tags were added, so the existing catalogue and every
// existing caller keep their current behaviour. A listing without a price is not a listing
// a build can buy, so it does not make a component available in a market.
//
// Pure data and pure helpers: no catalogue, no React, safe on server and client alike.

import { DEFAULT_REGION, REGIONS, REGION_CODES, normalizeRegionCode } from "./regions.js";

export const DEFAULT_MARKET = DEFAULT_REGION;

// market code -> the shops that market prices against. regions.js stays the single source
// of truth for the shop lists (they are also what the UI prints); duplicating the names
// here would let the engine and the shop line drift apart.
export const MARKETS = Object.freeze(
  Object.fromEntries(REGION_CODES.map((code) => [code, REGIONS[code].shops])),
);

// An unknown or missing code is the default market, not an error: a bad share link or a
// stale cookie should still produce a usable suggestion. Same rule as regionOf().
export function normalizeMarket(market) {
  const code = normalizeRegionCode(market);
  return Object.hasOwn(MARKETS, code) ? code : DEFAULT_MARKET;
}

export function currencyForMarket(market = DEFAULT_MARKET) {
  return REGIONS[normalizeMarket(market)].currency;
}

// `offers` (lib/catalog.js) and raw `listings` (the normaliser's output) spell price
// differently; accept either so the helper also works on catalogue-shaped fixtures.
export function listingPriceCents(listing) {
  return listing?.priceCents ?? listing?.price_cents ?? null;
}

// A component's listings in `market`, cheapest first is NOT guaranteed — callers that care
// use cheapestListingForMarket. Components without listings give [].
export function listingsForMarket(component, market = DEFAULT_MARKET) {
  const code = normalizeMarket(market);
  const currency = REGIONS[code].currency;
  const listings = component?.offers?.length
    ? component.offers
    : component?.listings ?? component?.offers ?? [];
  return listings.filter((listing) => {
    if (listingPriceCents(listing) === null) return false;
    const tagged = normalizeRegionCode(listing.market);
    // Untagged listings predate market tags and are Finnish by construction.
    if (tagged !== code && !(tagged === "" && code === DEFAULT_MARKET)) return false;
    // A listing whose currency contradicts its market cannot be quoted as that market's
    // price: skip it rather than add dollars to rupiah.
    if (listing.currency && String(listing.currency).toUpperCase() !== currency) return false;
    return true;
  });
}

// The listing a build in `market` would buy, or null when the market cannot buy the part.
export function cheapestListingForMarket(component, market = DEFAULT_MARKET) {
  return listingsForMarket(component, market).reduce(
    (best, listing) =>
      best && listingPriceCents(best) <= listingPriceCents(listing) ? best : listing,
    null,
  );
}
