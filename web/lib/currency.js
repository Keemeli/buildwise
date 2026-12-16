// Money for a five-market catalogue: Finnish euro prices, Indonesian rupiah, Singapore
// dollars, Korean won and Japanese yen — each with the VAT/GST that a comparison must
// not blur.
//
// Two conventions decide everything here:
//
//  * Prices are stored as integer minor units, and the size of that unit is a property
//    of the currency (see MINOR_SCALE). EUR, IDR and SGD are stored in cents (82900 =
//    829.00 EUR, 139900 = S$1,399.00). KRW and JPY are stored as whole won / yen
//    (1299000 = ₩1,299,000; 19980 = ¥19,980) because neither currency has a subunit in
//    retail use — Korean and Japanese shops quote whole amounts, and inventing a
//    hundredth would make every parsed price a rounding guess. `formatPrice` divides by
//    the same scale, so a stored value and a displayed value always agree.
//
//  * A shelf price is a gross price in every market here. Shops quote the amount a
//    buyer pays, tax included, so `vatBreakdown` makes the caller say `includesVat` and
//    reports the net and the tax next to the gross. It never adds or removes tax on its
//    own, and it returns null when the caller does not state the basis — a silent
//    assumption would overstate or understate every offer by the local rate (11 % ID,
//    9 % SG, 10 % JP, 10 % KR).
//
// The parsers accept the shop formats the scraper actually receives — `"9939000.00"`,
// `"S$1,399.00"`, `"1,299,000원"`, `"19,980円"`, `"¥19,980"` — and reject ambiguous
// human formats such as `"9.939.000"`: in that string the dots could be thousands
// separators (ID) or a decimal point, and guessing wrong is off by a factor of a
// thousand. A rejected value is null, so a bad row disappears from the comparison
// instead of becoming a fake price.
//
// Dependency-free and pure: `Intl` only, no fetch, no clock, no globals. The check script
// loads this file through a data: URL, the same way `check-data-contract.mjs` loads
// `lib/labels.js`, so it must not import anything at runtime.

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

// How many minor units make one major unit. EUR/IDR/SGD keep cents; KRW and JPY are
// whole units by convention (see the header). Every parse and every format goes through
// this table, so adding a currency cannot silently pick up the wrong scale.
const MINOR_SCALE = Object.freeze({ EUR: 100, IDR: 100, SGD: 100, KRW: 1, JPY: 1 });

/**
 * How many minor units make one major unit in `currency` (100 for EUR/IDR/SGD, 1 for
 * KRW/JPY), or null for a currency this module does not know. The scale is never guessed:
 * `getBuild` needs it to read a budget typed in the market's own major units, and
 * `BudgetForm` needs it to turn a minimum (stored in minor units) back into a slider value.
 */
export function minorScale(currency) {
  if (typeof currency !== "string") return null;
  return MINOR_SCALE[currency.toUpperCase()] ?? null;
}

/**
 * An amount in major units of `currency` → integer minor units, or null when either is
 * invalid. 1200 EUR → 120000; 2000000 JPY → 2000000. A budget URL is written in the
 * market's own major units, so this is the only correct way to compare it with catalogue
 * prices (which are stored in minor units).
 */
export function toMinorUnits(amount, currency) {
  const scale = minorScale(currency);
  if (scale === null || !isFiniteNumber(amount) || amount < 0) return null;
  const units = Math.round(amount * scale);
  return Number.isSafeInteger(units) ? units : null;
}

/**
 * Integer minor units → major units of `currency` (the inverse of `toMinorUnits`), or
 * null when the input is invalid. 120000 EUR → 1200; 2000000 JPY → 2000000.
 */
export function fromMinorUnits(minorUnits, currency) {
  const scale = minorScale(currency);
  if (scale === null || !isFiniteNumber(minorUnits)) return null;
  return minorUnits / scale;
}

// Currencies that are displayed with a fixed number of decimals. IDR is pinned to zero:
// Node's ICU renders `Rp 9.939.000,00`, but no Indonesian shop prices in sen, and a
// comparison table that shows ",00" on every rupiah row reads like a data error. KRW and
// JPY are likewise whole-unit currencies.
const DISPLAY_DIGITS = { IDR: 0, EUR: 2, SGD: 2, KRW: 0, JPY: 0 };

// Consumer tax by country. Kept as a table so another country can be added without
// changing the shape of the helper, and so each rate is easy to point at when it changes.
//   ID — PPN 11 %
//   SG — GST 9 %
//   JP — consumption tax 10 % (the standard rate; the reduced 8 % rate applies to food,
//        which is not what a PC-parts catalogue sells)
//   KR — VAT 10 %
export const VAT_RATES = Object.freeze({ ID: 0.11, SG: 0.09, JP: 0.1, KR: 0.1 });

// The currency a country's VAT is denominated in, so a breakdown can label itself
// without the caller passing the currency again.
const VAT_CURRENCY = Object.freeze({ ID: "IDR", SG: "SGD", JP: "JPY", KR: "KRW" });

// Prefixes and suffixes shops put around an amount. Stripped once each, after whitespace
// is removed. A bare "$" is deliberately not accepted for SGD: it is also USD, and a
// currency guess is exactly the mistake this module refuses to make.
const AFFIXES = Object.freeze({
  EUR: { prefix: /^(?:€|EUR)/i, suffix: /(?:€|EUR)$/i },
  IDR: { prefix: /^(?:Rp\.?|IDR)/i, suffix: /(?:IDR)$/i },
  SGD: { prefix: /^(?:S\$|SGD)/i, suffix: /(?:SGD)$/i },
  KRW: { prefix: /^(?:₩|KRW)/i, suffix: /(?:₩|원|KRW)$/i },
  JPY: { prefix: /^(?:¥|￥|JPY)/i, suffix: /(?:¥|￥|円|JPY)$/i },
});

const PLAIN_AMOUNT = /^\d+(?:\.\d{1,2})?$/;
const GROUPED_AMOUNT = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/;
const PLAIN_WHOLE = /^\d+$/;
const GROUPED_WHOLE = /^\d{1,3}(?:,\d{3})+$/;

const RUPIAH_PATTERN = /^\d+(\.\d{1,2})?$/;

/**
 * Any supported shop price → integer minor units for that currency, or null.
 *
 * Accepts the machine format (`"9939000.00"`), thousands separators in valid groups
 * (`"S$1,399.00"`, `"1,299,000원"`, `"19,980円"`, `"¥19,980"`), and a non-negative JS
 * number treated as whole major units. The scale comes from the currency: `1399` SGD is
 * 139900 cents, `19980` JPY is 19980 yen.
 *
 * Rejects what it cannot read unambiguously — null, undefined, "", "abc", NaN, a
 * negative amount, `"9.939.000"`, `"1.399,00"` — with null rather than NaN. The null is
 * the contract: callers can drop the row, and no downstream sum sees NaN.
 */
export function parsePrice(value, currency) {
  if (typeof currency !== "string") return null;
  const code = currency.toUpperCase();
  const scale = MINOR_SCALE[code];
  if (!scale) return null;

  if (isFiniteNumber(value)) {
    if (value < 0) return null;
    const units = Math.round(value * scale);
    return Number.isSafeInteger(units) ? units : null;
  }
  if (typeof value !== "string") return null;

  // Shops sometimes prefix/suffix the currency and always pad; neither carries
  // information. A non-breaking space is what an HTML copy/paste leaves behind.
  const affixes = AFFIXES[code];
  const text = value
    .replace(/[\s\u00a0\u202f]/g, "")
    .replace(affixes.prefix, "")
    .replace(affixes.suffix, "");
  if (text === "") return null;

  if (scale === 1) {
    // Whole-unit currency: a decimal point means the scraper handed us something it
    // did not understand (or a subunit these markets do not quote), so refuse it.
    if (!PLAIN_WHOLE.test(text) && !GROUPED_WHOLE.test(text)) return null;
    const units = Number(text.replace(/,/g, ""));
    return Number.isSafeInteger(units) ? units : null;
  }

  // Cents currency. A comma is only a thousands separator when it is part of a valid
  // grouping; otherwise the string is ambiguous and is refused rather than guessed.
  if (text.includes(",") ? !GROUPED_AMOUNT.test(text) : !PLAIN_AMOUNT.test(text)) return null;

  const [whole, fraction = ""] = text.replace(/,/g, "").split(".");
  const units = Number(whole) * scale + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(units) ? units : null;
}

/**
 * Rupiah as written by the shop → integer minor units (cents of rupiah), or null.
 *
 * Accepts `"9939000.00"`, `"9939000"`, `"Rp 9939000.00"` and the equivalent
 * non-negative JS number (treated as whole rupiah, not cents). Anything else — null,
 * undefined, "", "abc", NaN, a negative amount, or an ambiguous `"9.939.000"` — is null.
 * The null is the contract: callers can drop the row, and no downstream sum sees NaN.
 *
 * Kept as its own export because the Indonesian pipeline calls it by name; it is the
 * IDR case of `parsePrice`, with rupiah's stricter no-comma rule preserved.
 */
export function parseRupiah(value) {
  if (isFiniteNumber(value)) {
    if (value < 0) return null;
    const cents = Math.round(value * 100);
    return Number.isSafeInteger(cents) ? cents : null;
  }
  if (typeof value !== "string") return null;

  // Shops sometimes prefix the currency and always pad; neither carries information.
  // A non-breaking space is what an HTML copy/paste leaves behind.
  const cleaned = value.replace(/[\s\u00a0]/g, "").replace(/^Rp\.?/i, "");
  if (!RUPIAH_PATTERN.test(cleaned)) return null;

  const [whole, fraction = ""] = cleaned.split(".");
  const cents = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * Minor units of any supported currency → euro minor units (cents) at `rate`.
 *
 * `rate` is EUR minor units per one source minor unit, so the arithmetic is the same
 * shape for every market even though the stored unit differs: 9,939,000 IDR (993900000
 * rupiah cents) at 0.00006 gives 59634 euro cents; 1,299,000 KRW (1299000 won) at
 * ~0.069 gives 89,586 euro cents. The result is rounded once, to the nearest euro cent;
 * there is no second rounding step and no intermediate euro float kept around. A
 * missing/invalid amount or a non-positive rate is null rather than NaN or Infinity.
 */
export function toEur(minorUnits, rate) {
  if (!isFiniteNumber(minorUnits) || !isFiniteNumber(rate) || rate <= 0) return null;
  return Math.round(minorUnits * rate);
}

/**
 * `Intl.NumberFormat` for a price in minor units: 82900 + "EUR" + "fi-FI" → "829,00 €",
 * 993900000 + "IDR" + "id-ID" → "Rp 9.939.000", 139900 + "SGD" + "en-SG" → "$1,399.00",
 * 1299000 + "KRW" + "ko-KR" → "₩1,299,000", 19980 + "JPY" + "ja-JP" → "￥19,980".
 * Grouping, symbol placement and the decimal separator all come from the locale, so
 * nothing here hard-codes a separator.
 *
 * `minorUnits` is the integer value used everywhere else in the app, divided by that
 * currency's scale (cents for EUR/IDR/SGD, whole units for KRW/JPY). Invalid input, an
 * unknown currency code or a locale Intl rejects returns null — the UI shows nothing
 * rather than "NaN €".
 */
export function formatPrice(minorUnits, currency, locale) {
  if (!isFiniteNumber(minorUnits)) return null;
  if (typeof currency !== "string" || !/^[A-Za-z]{3}$/.test(currency)) return null;
  const code = currency.toUpperCase();
  const scale = MINOR_SCALE[code] ?? 100;
  const digits = DISPLAY_DIGITS[code] ?? 2;

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(minorUnits / scale);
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
 * Split an amount into gross (tax included), net and the tax itself, in minor units.
 *
 * `includesVat` is required and must be a boolean:
 *   true  — the amount is what the shop lists (the normal case in all five markets),
 *           so the tax is carved out of it and `gross` is the amount passed in;
 *   false — the amount is a net figure, so the tax is added and `gross` is the result.
 * Omitting it returns null instead of assuming a basis: adding 9 % GST to a price that
 * already contains it, or removing it twice, is exactly the error this module exists to
 * prevent. Every result carries the `includesVat` it was computed with, so the UI can
 * say which number it is showing.
 *
 * Invariant in both directions: `net + vat === gross` exactly, because the smaller
 * figure is derived by subtraction rather than rounded a second time.
 */
export function vatBreakdown(minorUnits, { country = "ID", includesVat } = {}) {
  if (!isFiniteNumber(minorUnits) || minorUnits < 0) return null;
  if (typeof includesVat !== "boolean") return null;
  const rate = vatRate(country);
  if (rate === null) return null;

  const key = country.toUpperCase();
  const currency = VAT_CURRENCY[key];
  if (!currency) return null;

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
    country: key,
    currency,
    rate,
    includesVat,
    gross,
    net,
    vat,
  };
}
