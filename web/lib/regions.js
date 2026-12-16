// Market metadata: which shops a market prices against, in which currency and locale,
// and how that market's consumer prices relate to VAT.
//
// Pure data and pure helpers: no imports, no React, no catalogue access. Safe to import
// from server components, client components and plain `node` scripts alike. Everything is
// frozen, so a typo that tries to mutate a region fails loudly instead of leaking between
// requests.

export const DEFAULT_REGION = "fi";

// `currencyFractionDigits` is how the currency is written, not how prices are stored: the
// catalogue keeps integer minor units (cents / sen), so IDR prices are stored as sen and
// shown without decimals. `vatIncluded` says whether the shelf price already contains VAT;
// `vatRate` is the rate that is included (0.255 = 25.5 %), or null while it is unverified.
const REGION_LIST = [
  {
    code: "fi",
    currency: "EUR",
    locale: "fi-FI",
    timeZone: "Europe/Helsinki",
    shops: ["Datatronic", "Jimms", "Proshop"],
    vatRate: 0.255,
    vatIncluded: true,
    currencyFractionDigits: 2,
  },
  {
    code: "id",
    currency: "IDR",
    locale: "id-ID",
    timeZone: "Asia/Jakarta",
    shops: ["Nanokomputer"],
    vatRate: 0.11, // PPN
    vatIncluded: true,
    currencyFractionDigits: 0,
  },
];

function freezeRegion(region) {
  return Object.freeze({ ...region, shops: Object.freeze([...region.shops]) });
}

export const REGIONS = Object.freeze(
  Object.fromEntries(REGION_LIST.map((region) => [region.code, freezeRegion(region)])),
);

// Stable order for switches and checks (insertion order of REGIONS).
export const REGION_CODES = Object.freeze(Object.keys(REGIONS));

// " FI " and "Fi" are the same market; anything that is not a string is not a market.
export function normalizeRegionCode(code) {
  return typeof code === "string" ? code.trim().toLowerCase() : "";
}

export function isValidRegion(code) {
  const key = normalizeRegionCode(code);
  // Object.hasOwn, not `in`: "toString" or "__proto__" must not look like a market.
  return key !== "" && Object.hasOwn(REGIONS, key);
}

// Unknown or missing code falls back to the default market instead of throwing: a bad
// share link or a stale cookie should still render a usable page. The own-property guard
// matters: REGIONS inherits Object.prototype, so a bare lookup would answer "constructor".
export function regionOf(code) {
  const key = normalizeRegionCode(code);
  return Object.hasOwn(REGIONS, key) ? REGIONS[key] : REGIONS[DEFAULT_REGION];
}

// "Datatronic · Jimms · Proshop" — the shop line shown under the prices.
export function regionShops(code) {
  return regionOf(code).shops.join(" · ");
}

// Catalogue dates are calendar dates (YYYY-MM-DD), so they are formatted in UTC exactly
// like the footer does. Returns "" for an unparseable date rather than "Invalid Date".
export function formatRegionDate(date, code = DEFAULT_REGION, options = {}) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return "";
  return value.toLocaleDateString(regionOf(code).locale, { timeZone: "UTC", ...options });
}
