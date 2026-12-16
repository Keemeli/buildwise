// Money for a two-country catalogue: Indonesian shop prices (rupiah) shown next to
// Finnish ones (euro), plus the Indonesian VAT (PPN) that a comparison must not blur.
//
// Two conventions decide everything here:
//
//  * Prices are stored as integer minor units — cents — in both currencies. The Finnish
//    pipeline already writes `price_cents` (82900 = 829.00 EUR), and rupiah is given the
//    same shape (9939000.00 IDR = 993900000) so that conversion and VAT arithmetic never
//    run on floats that drift. Rupiah's sen is not used in shops, but keeping the two
//    decimal places is what makes `parseRupiah` exact rather than a rounding guess.
//
//  * A rupiah price is a gross price. Indonesian shops quote the amount a buyer pays,
//    PPN included, so `vatBreakdown` makes the caller say `includesVat` and reports the
//    net and the tax next to the gross. It never adds or removes 11% on its own, and it
//    returns null when the caller does not state the basis — a silent assumption here
//    would overstate or understate every Indonesian offer by 11%.
//
// The parser accepts the machine format the scraper actually receives — `"9939000.00"`,
// optional `Rp` prefix, no thousands separators — and rejects ambiguous human formats
// such as `"9.939.000"`: in that string the dots could be thousands separators (ID) or
// a decimal point, and guessing wrong is off by a factor of a thousand. A rejected value
// is null, so a bad row disappears from the comparison instead of becoming a fake price.
//
// Dependency-free and pure: `Intl` only, no fetch, no clock, no globals. The check script
// loads this file through a data: URL, the same way `check-data-contract.mjs` loads
// `lib/labels.js`, so it must not import anything at runtime.

const MINOR_PER_UNIT = 100;
const RUPIAH_PATTERN = /^\d+(\.\d{1,2})?$/;

// Currencies that are displayed with a fixed number of decimals. IDR is pinned to zero:
// Node's ICU renders `Rp 9.939.000,00`, but no Indonesian shop prices in sen, and a
// comparison table that shows ",00" on every rupiah row reads like a data error.
const DISPLAY_DIGITS = { IDR: 0, EUR: 2 };

// Indonesia's PPN. Kept as a table so a second country can be added without changing
// the shape of the helper, and so the rate is easy to point at when it changes.
export const VAT_RATES = Object.freeze({ ID: 0.11 });

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

/**
 * Rupiah as written by the shop → integer minor units (cents of rupiah), or null.
 *
 * Accepts `"9939000.00"`, `"9939000"`, `"Rp 9939000.00"` and the equivalent
 * non-negative JS number (treated as whole rupiah, not cents). Anything else — null,
 * undefined, "", "abc", NaN, a negative amount, or an ambiguous `"9.939.000"` — is null.
 * The null is the contract: callers can drop the row, and no downstream sum sees NaN.
 */
export function parseRupiah(value) {
  if (isFiniteNumber(value)) {
    if (value < 0) return null;
    const cents = Math.round(value * MINOR_PER_UNIT);
    return Number.isSafeInteger(cents) ? cents : null;
  }
  if (typeof value !== "string") return null;

  // Shops sometimes prefix the currency and always pad; neither carries information.
  // A non-breaking space is what an HTML copy/paste leaves behind.
  const cleaned = value.replace(/[\s\u00a0]/g, "").replace(/^Rp\.?/i, "");
  if (!RUPIAH_PATTERN.test(cleaned)) return null;

  const [whole, fraction = ""] = cleaned.split(".");
  const cents = Number(whole) * MINOR_PER_UNIT + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * Rupiah minor units → euro minor units at `rate` (EUR per IDR, as a decimal).
 *
 * `rate = 0.00006` means 1 IDR buys 0.00006 EUR (1 EUR ≈ 16,667 IDR). The result is
 * rounded once, to the nearest euro cent; there is no second rounding step and no
 * intermediate euro float kept around. A missing/invalid amount or a non-positive rate
 * is null rather than NaN or Infinity.
 */
export function toEur(centsIdr, rate) {
  if (!isFiniteNumber(centsIdr) || !isFiniteNumber(rate) || rate <= 0) return null;
  return Math.round(centsIdr * rate);
}

/**
 * `Intl.NumberFormat` for a price in minor units: 82900 + "EUR" + "fi-FI" → "829,00 €",
 * 993900000 + "IDR" + "id-ID" → "Rp 9.939.000". Grouping, symbol placement and the
 * decimal comma all come from the locale, so nothing here hard-codes a separator.
 *
 * `minorUnits` is the integer cents value used everywhere else in the app. Invalid
 * input, an unknown currency code or a locale Intl rejects returns null — the UI shows
 * nothing rather than "NaN €".
 */
export function formatPrice(minorUnits, currency, locale) {
  if (!isFiniteNumber(minorUnits)) return null;
  if (typeof currency !== "string" || !/^[A-Za-z]{3}$/.test(currency)) return null;
  const code = currency.toUpperCase();
  const digits = DISPLAY_DIGITS[code] ?? 2;

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(minorUnits / MINOR_PER_UNIT);
  } catch {
    // Unknown currency or malformed locale tag.
    return null;
  }
}

/** The VAT rate for a country, or null when this module has no rule for it. */
export function vatRate(country = "ID") {
  if (typeof country !== "string") return null;
  return VAT_RATES[country.toUpperCase()] ?? null;
}

/**
 * Split an amount into gross (VAT included), net and the VAT itself, in minor units.
 *
 * `includesVat` is required and must be a boolean:
 *   true  — the amount is what the shop lists (the normal case for Indonesian shops),
 *           so the VAT is carved out of it and `gross` is the amount passed in;
 *   false — the amount is a net figure, so the VAT is added and `gross` is the result.
 * Omitting it returns null instead of assuming a basis: adding 11% to a price that
 * already contains it, or removing it twice, is exactly the error this module exists
 * to prevent. Every result carries the `includesVat` it was computed with, so the UI
 * can say which number it is showing.
 *
 * Invariant in both directions: `net + vat === gross` exactly, because the smaller
 * figure is derived by subtraction rather than rounded a second time.
 */
export function vatBreakdown(minorUnits, { country = "ID", includesVat } = {}) {
  if (!isFiniteNumber(minorUnits) || minorUnits < 0) return null;
  if (typeof includesVat !== "boolean") return null;
  const rate = vatRate(country);
  if (rate === null) return null;

  const amount = Math.round(minorUnits);
  let gross;
  let net;
  let vat;
  if (includesVat) {
    gross = amount;
    vat = Math.round((gross * rate) / (1 + rate));
    net = gross - vat;
  } else {
    net = amount;
    vat = Math.round(net * rate);
    gross = net + vat;
  }
  return {
    country: country.toUpperCase(),
    currency: "IDR",
    rate,
    includesVat,
    gross,
    net,
    vat,
  };
}
