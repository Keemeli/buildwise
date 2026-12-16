// Country-limited filtering for the parts picker.
//
// Pure data in, pure data out: no React, no fetch, no clock, no catalogue access. The
// only import is the market table (lib/regions.js), which is itself dependency-free, so
// this module runs unchanged in the browser bundle and in a plain `node` script.
//
// The rule matches lib/markets.js, so availability and price selection can never
// disagree about a row:
//
//   * a listing belongs to the market in its `market` field (trimmed, lower-cased);
//   * a listing with no usable `market` — the pre-tag catalogue, every row of which was
//     scraped in Finland — belongs to the default market ('fi'), not to every market;
//   * a component is available in a market when it declares that market itself or when
//     at least one of its listings does;
//   * a component with no market information at all is treated as Finnish too, so a
//     legacy row keeps appearing in the default market instead of vanishing everywhere.
//
// The consequence is the one the picker needs: a market never sees a part it cannot buy,
// and no row is silently dropped from its own market.

import {
  DEFAULT_REGION,
  REGION_CODES,
  isValidRegion,
  normalizeRegionCode,
} from "./regions.js";

// A valid market code, or null. An absent, blank or unknown `market` carries no
// information — "undefined" and "constructor" are not markets.
function marketCode(value) {
  return isValidRegion(value) ? normalizeRegionCode(value) : null;
}

// The listings a component carries. Client rows use `offers` (lib/catalog.js), scraped
// rows use `listings`; prefer whichever one actually has entries so an empty `listings: []`
// cannot hide the offers beside it.
function listingsOf(component) {
  if (Array.isArray(component?.listings) && component.listings.length > 0) return component.listings;
  if (Array.isArray(component?.offers)) return component.offers;
  return [];
}

/**
 * The markets a component's shop line covers, in REGION_CODES order.
 *
 * Accepts an array of listings/offers (or a single one). Each entry is read from its
 * `market` field; an entry without one counts as DEFAULT_REGION, the market every listing
 * predates the tag in. Empty input yields [] — there is no shop line to attribute.
 */
export function marketsForShopLine(listings) {
  const entries = Array.isArray(listings) ? listings : listings ? [listings] : [];
  const found = new Set();
  for (const listing of entries) {
    if (!listing || typeof listing !== "object") continue;
    found.add(marketCode(listing.market) ?? DEFAULT_REGION);
  }
  return REGION_CODES.filter((code) => found.has(code));
}

/**
 * Whether `component` can be bought in `market`.
 *
 * The component's own `market` field is authoritative when present; otherwise its
 * listings decide, and a component with none is the default market. An unknown `market`
 * argument falls back to the default market, matching regionOf()'s behaviour.
 */
export function componentAvailableIn(component, market) {
  if (!component || typeof component !== "object") return false;
  const target = isValidRegion(market) ? normalizeRegionCode(market) : DEFAULT_REGION;

  const own = marketCode(component.market);
  if (own) return own === target;

  const markets = marketsForShopLine(listingsOf(component));
  if (markets.length === 0) return target === DEFAULT_REGION;
  return markets.includes(target);
}

/**
 * `components` filtered to the ones sellable in `market`, in the same order and as a new
 * array (the caller's list is never mutated). A non-array is an empty result.
 */
export function filterByMarket(components, market) {
  if (!Array.isArray(components)) return [];
  return components.filter((component) => componentAvailableIn(component, market));
}
