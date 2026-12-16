#!/usr/bin/env node
/**
 * Checks for `lib/currency.js` — the seam where rupiah, Singapore dollars, won and yen
 * meet the euro.
 *
 * The failure mode here is not a crash, it is money that looks plausible:
 *   - `Number("9939000.00")` is fine, but `Number("")` is 0 and `Number("abc")` is NaN,
 *     so a missing shop price can turn into "free" or into "NaN €";
 *   - 82900 means 829.00 EUR while an Indonesian shop says 9939000 for the same kind of
 *     part, so mixing major and minor units is off by a factor of a hundred;
 *   - Indonesian prices include 11% PPN, so converting one and then "adding VAT" for
 *     display overstates every rupiah offer by 11% — and removing it understates it.
 *
 * This script pins each of those: parsing, conversion at a fixed rate, locale
 * formatting, the VAT round-trip, and null-in/null-out. It is dependency-free (node
 * only, no test runner) and imports the real module through a data: URL, because the
 * app does not set "type": "module" — the same trick as `check-data-contract.mjs`.
 *
 * Run: npm run check:currency
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const currencySource = readFileSync(join(webRoot, "lib", "currency.js"), "utf8");
const { parseRupiah, parsePrice, toEur, formatPrice, vatRate, vatBreakdown } = await import(
  `data:text/javascript;charset=utf-8,${encodeURIComponent(currencySource)}`
);

const notes = [];
const failures = [];
const check = (name, fn) => {
  try {
    const detail = fn();
    notes.push(`  ok   ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    failures.push(`  FAIL ${name} — ${error.message}`);
  }
};
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

// A fixed, deliberately round rate for the check: 1 EUR = 16,666.67 IDR. Production
// reads the live rate from configuration; the test must not, or it would pass and fail
// with the market.
const RATE = 0.00006;
const PRICE_IDR = "9939000.00"; // 9,939,000 rupiah
const PRICE_CENTS_IDR = 993900000;
const PRICE_CENTS_EUR = 59634; // 596.34 EUR at RATE

const group = (text) => text.replace(/[\s\u00a0]/g, " ");

// ---------------------------------------------------------------------------
check("parseRupiah reads the shop's machine format exactly", () => {
  assert(parseRupiah(PRICE_IDR) === PRICE_CENTS_IDR,
    `"${PRICE_IDR}" parsed as ${parseRupiah(PRICE_IDR)}, expected ${PRICE_CENTS_IDR}`);
  assert(parseRupiah("9939000") === PRICE_CENTS_IDR, "a whole-rupiah string without decimals must parse");
  assert(parseRupiah("Rp 9939000.00") === PRICE_CENTS_IDR, "an Rp prefix must not change the amount");
  assert(parseRupiah("9939000.5") === 993900050, "one decimal place must mean 50 sen, not 5");
  assert(parseRupiah(9939000) === PRICE_CENTS_IDR, "a JS number is whole rupiah, not cents");
  assert(parseRupiah("0") === 0, "zero must stay zero, not become null");
  return `"${PRICE_IDR}" → ${PRICE_CENTS_IDR} cents`;
});

check("ambiguous or missing prices are null, never 0 or NaN", () => {
  // "9.939.000" is the human Indonesian format (dots = thousands), but the same dots
  // could be a decimal point. The parser refuses rather than guessing a factor of 1000.
  const bad = [null, undefined, "", "   ", "abc", "9.939.000", "9.939.000,00", "1,5", NaN, Infinity, -5, {}, []];
  for (const value of bad) {
    const parsed = parseRupiah(value);
    assert(parsed === null, `${JSON.stringify(value)} parsed as ${parsed}, expected null`);
    assert(!Number.isNaN(parsed), `${JSON.stringify(value)} produced NaN`);
  }
  return `${bad.length} invalid inputs all null`;
});

// ---------------------------------------------------------------------------
check("a known rupiah price converts to the expected euro at a fixed rate", () => {
  const eur = toEur(PRICE_CENTS_IDR, RATE);
  assert(eur === PRICE_CENTS_EUR,
    `${PRICE_CENTS_IDR} IDR cents at ${RATE} EUR/IDR = ${eur} EUR cents, expected ${PRICE_CENTS_EUR}`);
  // The converted amount must be the same number the UI would show as 596.34.
  const shown = formatPrice(eur, "EUR", "fi-FI");
  assert(group(shown).includes("596,34"), `converted price formats as "${shown}", expected 596,34`);
  return `9,939,000 IDR → ${(eur / 100).toFixed(2)} EUR at ${RATE}`;
});

check("conversion refuses missing amounts and bad rates", () => {
  const bad = [
    [null, RATE], [undefined, RATE], [PRICE_CENTS_IDR, null], [PRICE_CENTS_IDR, 0],
    [PRICE_CENTS_IDR, -RATE], [PRICE_CENTS_IDR, NaN], [NaN, RATE],
  ];
  for (const [cents, rate] of bad) {
    const eur = toEur(cents, rate);
    assert(eur === null, `toEur(${cents}, ${rate}) = ${eur}, expected null`);
    assert(!Number.isNaN(eur), "toEur produced NaN");
  }
  return `${bad.length} invalid conversions all null`;
});

// ---------------------------------------------------------------------------
check("formatting uses locale thousands separators for both currencies", () => {
  // 1,234,567 IDR and 1,234,567.89 EUR: enough digits to force grouping in each locale.
  const idr = group(formatPrice(123456700, "IDR", "id-ID"));
  assert(idr === "Rp 1.234.567", `IDR formatted as "${idr}", expected "Rp 1.234.567"`);
  assert(!idr.includes(",00"), `IDR must not show sen decimals, got "${idr}"`);

  const eur = group(formatPrice(123456789, "EUR", "fi-FI"));
  assert(eur === "1 234 567,89 €", `EUR formatted as "${eur}", expected "1 234 567,89 €"`);

  const plain = formatPrice(59634, "EUR", "fi-FI");
  assert(group(plain) === "596,34 €", `small EUR formatted as "${plain}", expected "596,34 €"`);
  return `IDR "${idr}", EUR "${eur}"`;
});

check("formatPrice returns null instead of NaN text", () => {
  const cases = [
    [null, "EUR", "fi-FI"], [undefined, "EUR", "fi-FI"], [NaN, "EUR", "fi-FI"],
    [PRICE_CENTS_IDR, "EURO", "id-ID"], [PRICE_CENTS_IDR, "EUR", "fi_FI"],
    [PRICE_CENTS_IDR, "EUR", ""],
    [PRICE_CENTS_IDR, null, "id-ID"],
  ];
  for (const args of cases) {
    const text = formatPrice(...args);
    assert(text === null, `formatPrice(${args.join(", ")}) = "${text}", expected null`);
    assert(!String(text).includes("NaN"), "formatPrice produced NaN text");
  }
  return `${cases.length} invalid formattings all null`;
});

// ---------------------------------------------------------------------------
check("VAT gross and net round-trip exactly, and 11% is only applied once", () => {
  assert(vatRate("ID") === 0.11 && vatRate("id") === 0.11, "the ID rate must be 11% for either casing");
  assert(vatRate("FI") === null, "a country with no rule must not borrow Indonesia's rate");

  // The shop's price already contains PPN: carving it out must leave gross untouched.
  const grossCase = vatBreakdown(PRICE_CENTS_IDR, { country: "ID", includesVat: true });
  assert(grossCase !== null, "a gross breakdown returned null");
  assert(grossCase.gross === PRICE_CENTS_IDR,
    `gross changed from ${PRICE_CENTS_IDR} to ${grossCase.gross} — VAT must not be added to a listed price`);
  assert(grossCase.net + grossCase.vat === grossCase.gross,
    `net ${grossCase.net} + vat ${grossCase.vat} ≠ gross ${grossCase.gross}`);
  assert(Math.abs(grossCase.vat / grossCase.gross - 0.11 / 1.11) < 1e-6,
    `the carved-out VAT is ${grossCase.vat}, not 11/111 of the gross`);

  // Round-trip: the net of a gross price, treated as net, must give back the gross.
  for (const amount of [PRICE_CENTS_IDR, 100000, 82900, 1]) {
    const a = vatBreakdown(amount, { includesVat: true });
    const b = vatBreakdown(a.net, { includesVat: false });
    assert(Math.abs(b.gross - amount) <= 1,
      `${amount} → net ${a.net} → gross ${b.gross}; round-trip drifted more than one cent`);
    assert(a.net + a.vat === a.gross && b.net + b.vat === b.gross,
      "a breakdown's own arithmetic does not add up");
  }
  return `gross ${grossCase.gross} = net ${grossCase.net} + vat ${grossCase.vat}, round-trip stable`;
});

check("VAT refuses to guess the basis or the country", () => {
  // No `includesVat` at all: the function must not default to either direction.
  assert(vatBreakdown(PRICE_CENTS_IDR) === null, "a missing VAT basis must return null");
  assert(vatBreakdown(PRICE_CENTS_IDR, { country: "ID" }) === null, "a missing basis with a country must still be null");
  assert(vatBreakdown(PRICE_CENTS_IDR, { includesVat: "true" }) === null, "a string is not a boolean basis");
  assert(vatBreakdown(null, { includesVat: true }) === null, "a null amount must stay null");
  assert(vatBreakdown(PRICE_CENTS_IDR, { country: "FI", includesVat: true }) === null,
    "a country without a VAT rule must return null, not 0%");
  const net = vatBreakdown(100000, { includesVat: false });
  assert(net.gross === 111000 && net.vat === 11000,
    `100000 net at 11% should be 111000 gross / 11000 vat, got ${net.gross} / ${net.vat}`);
  return "missing basis, wrong type, null amount and unknown country all refused";
});

// ---------------------------------------------------------------------------
// Singapore, Korea, Japan. Fixed rates, chosen round: 1 EUR = 1.47 SGD = 1,449 KRW
// = 160 JPY, expressed as EUR cents per one stored minor unit (see toEur).
const RATE_SGD = 0.68;
const RATE_KRW = 0.069;
const RATE_JPY = 0.625;

check("parsePrice reads Singapore, Korean and Japanese shop formats", () => {
  assert(parsePrice("S$1,399.00", "SGD") === 139900,
    `"S$1,399.00" parsed as ${parsePrice("S$1,399.00", "SGD")}, expected 139900`);
  assert(parsePrice("1399", "SGD") === 139900, "whole SGD must be cents, not dollars");
  assert(parsePrice("SGD 1399.00", "sgd") === 139900, "a code prefix and lowercase currency must work");

  // KRW/JPY are stored as whole units: a thousands separator is grouping, never decimals.
  assert(parsePrice("1,299,000원", "KRW") === 1299000,
    `"1,299,000원" parsed as ${parsePrice("1,299,000원", "KRW")}, expected 1299000`);
  assert(parsePrice("₩1,299,000", "KRW") === 1299000, "a won sign must not change the amount");
  assert(parsePrice(1299000, "KRW") === 1299000, "a JS number is whole won, not cents");

  assert(parsePrice("19,980円", "JPY") === 19980,
    `"19,980円" parsed as ${parsePrice("19,980円", "JPY")}, expected 19980`);
  assert(parsePrice("¥19,980", "JPY") === 19980, "the half-width yen sign must parse");
  assert(parsePrice("￥19,980", "JPY") === 19980, "the full-width yen sign must parse");
  assert(parsePrice("JPY 19980", "JPY") === 19980, "a code prefix must parse");
  assert(parsePrice("0", "SGD") === 0 && parsePrice("0", "JPY") === 0,
    "zero must stay zero in every currency, not become null");
  return 'S$1,399.00 → 139900; 1,299,000원 → 1299000; 19,980円 → 19980';
});

check("malformed prices for the new currencies are null, never NaN", () => {
  const bad = [
    ["S$1,399.0O", "SGD"], ["S$", "SGD"], ["1.399,00", "SGD"], ["1,39,900", "SGD"],
    ["1,299,000.50", "KRW"], ["1,29,000", "KRW"], ["원", "KRW"], ["-₩1,000", "KRW"],
    ["19,980.5", "JPY"], ["¥", "JPY"], ["abc", "JPY"], [null, "SGD"], [undefined, "JPY"],
    [NaN, "KRW"], [Infinity, "SGD"], [-5, "JPY"], [{}, "KRW"], [[], "SGD"],
    ["1,399.00", "USD"], ["1,399.00", null],
  ];
  for (const [value, currency] of bad) {
    const parsed = parsePrice(value, currency);
    assert(parsed === null,
      `parsePrice(${JSON.stringify(value)}, ${JSON.stringify(currency)}) = ${parsed}, expected null`);
    assert(!Number.isNaN(parsed), `${JSON.stringify(value)} produced NaN`);
  }
  // Whole-unit currencies refuse a decimal point instead of inventing a subunit.
  assert(parsePrice("19,980.50", "JPY") === null, "JPY must not accept a fractional yen");
  return `${bad.length} invalid inputs all null`;
});

check("known SGD, KRW and JPY prices convert at fixed rates and format correctly", () => {
  const sgdEur = toEur(parsePrice("S$1,399.00", "SGD"), RATE_SGD);
  assert(sgdEur === 95132, `S$1,399.00 at ${RATE_SGD} = ${sgdEur} EUR cents, expected 95132`);
  assert(group(formatPrice(sgdEur, "EUR", "fi-FI")) === "951,32 €",
    `converted SGD showed as "${formatPrice(sgdEur, "EUR", "fi-FI")}"`);

  const krwEur = toEur(parsePrice("1,299,000원", "KRW"), RATE_KRW);
  assert(krwEur === 89631, `₩1,299,000 at ${RATE_KRW} = ${krwEur} EUR cents, expected 89631`);
  assert(group(formatPrice(krwEur, "EUR", "fi-FI")) === "896,31 €",
    `converted KRW showed as "${formatPrice(krwEur, "EUR", "fi-FI")}"`);

  const jpyEur = toEur(parsePrice("¥19,980", "JPY"), RATE_JPY);
  assert(jpyEur === 12488, `¥19,980 at ${RATE_JPY} = ${jpyEur} EUR cents, expected 12488`);
  assert(group(formatPrice(jpyEur, "EUR", "fi-FI")) === "124,88 €",
    `converted JPY showed as "${formatPrice(jpyEur, "EUR", "fi-FI")}"`);
  return `S$1,399 → ${sgdEur} · ₩1,299,000 → ${krwEur} · ¥19,980 → ${jpyEur} EUR cents`;
});

check("local formatting uses each locale's separators and symbol placement", () => {
  const sgd = group(formatPrice(139900, "SGD", "en-SG"));
  assert(sgd === "$1,399.00", `SGD formatted as "${sgd}", expected "$1,399.00"`);

  const krw = group(formatPrice(1299000, "KRW", "ko-KR"));
  assert(krw === "₩1,299,000", `KRW formatted as "${krw}", expected "₩1,299,000"`);
  assert(!krw.includes("."), `KRW must not show subunit decimals, got "${krw}"`);

  // ja-JP renders the full-width yen sign; grouping is still Western.
  const jpy = group(formatPrice(19980, "JPY", "ja-JP"));
  assert(jpy === "￥19,980", `JPY formatted as "${jpy}", expected "￥19,980"`);
  const jpyBig = group(formatPrice(1234567, "JPY", "ja-JP"));
  assert(jpyBig === "￥1,234,567", `large JPY formatted as "${jpyBig}"`);

  const sgdBig = group(formatPrice(123456789, "SGD", "en-SG"));
  assert(sgdBig === "$1,234,567.89", `large SGD formatted as "${sgdBig}"`);
  return `SGD "${sgd}", KRW "${krw}", JPY "${jpy}"`;
});

check("9 % GST and 10 % VAT/consumption tax round-trip exactly", () => {
  assert(vatRate("SG") === 0.09 && vatRate("sg") === 0.09, "the SG GST rate must be 9%");
  assert(vatRate("JP") === 0.1, "the JP consumption tax rate must be 10%");
  assert(vatRate("KR") === 0.1, "the KR VAT rate must be 10%");
  assert(vatRate("FI") === null, "FI still has no rule in this table");

  for (const [country, rate, currency] of [["SG", 0.09, "SGD"], ["JP", 0.1, "JPY"], ["KR", 0.1, "KRW"]]) {
    const included = vatBreakdown(100000, { country, includesVat: true });
    assert(included !== null, `${country}: a gross breakdown returned null`);
    assert(included.currency === currency, `${country}: breakdown labelled ${included.currency}, expected ${currency}`);
    assert(included.gross === 100000, `${country}: gross changed to ${included.gross} — tax must not be added`);
    assert(included.net + included.vat === included.gross, `${country}: net + vat ≠ gross`);

    const added = vatBreakdown(100000, { country, includesVat: false });
    const expectedGross = rate === 0.09 ? 109000 : 110000;
    const expectedVat = rate === 0.09 ? 9000 : 10000;
    assert(added.gross === expectedGross && added.vat === expectedVat,
      `${country}: 100000 net at ${rate} gave ${added.gross} / ${added.vat}, expected ${expectedGross} / ${expectedVat}`);

    for (const amount of [100000, 139900, 19980, 1]) {
      const a = vatBreakdown(amount, { country, includesVat: true });
      const b = vatBreakdown(a.net, { country, includesVat: false });
      assert(Math.abs(b.gross - amount) <= 1,
        `${country}: ${amount} → net ${a.net} → gross ${b.gross} drifted more than one minor unit`);
    }
  }

  // The basis is still mandatory for the new markets.
  for (const country of ["SG", "JP", "KR"]) {
    assert(vatBreakdown(100000, { country }) === null, `${country}: a missing basis must be null`);
    assert(vatBreakdown(100000, { country, includesVat: "true" }) === null,
      `${country}: a string is not a boolean basis`);
  }
  return "SG 9 %, JP 10 %, KR 10 % all round-trip; missing basis refused";
});

// ---------------------------------------------------------------------------
const total = notes.length + failures.length;
if (failures.length) {
  console.log(`\nCurrency FAILED — ${failures.length} of ${total} checks:\n`);
  console.log(failures.join("\n"));
  console.log("\nMoney must never be guessed; see the header of this file.\n");
  process.exit(1);
}
console.log(`\nCurrency ok — ${total} checks:\n`);
console.log(notes.join("\n"));
console.log("");
