// Shape and behaviour checks for lib/regions.js. Run: node scripts/check-regions.mjs
// Plain node, no test framework: this file must stay runnable in CI with only node.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_REGION,
  REGIONS,
  REGION_CODES,
  isValidRegion,
  normalizeRegionCode,
  regionOf,
  regionShops,
  formatRegionDate,
} from "../lib/regions.js";

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}

const REQUIRED_KEYS = [
  "code",
  "currency",
  "locale",
  "timeZone",
  "shops",
  "vatRate",
  "vatIncluded",
  "currencyFractionDigits",
];

check("default region is a known region", () => {
  assert.equal(DEFAULT_REGION, "fi");
  assert.ok(Object.hasOwn(REGIONS, DEFAULT_REGION));
});

check("table has fi, id, sg, kr and jp", () => {
  assert.deepEqual(Object.keys(REGIONS).sort(), ["fi", "id", "jp", "kr", "sg"]);
  assert.deepEqual([...REGION_CODES], Object.keys(REGIONS));
});

check("every region has the same complete shape", () => {
  for (const [code, region] of Object.entries(REGIONS)) {
    for (const key of REQUIRED_KEYS) assert.ok(key in region, `${code} is missing ${key}`);
    assert.equal(region.code, code, `${code}.code must match its key`);
    assert.match(region.currency, /^[A-Z]{3}$/, `${code}.currency`);
    assert.match(region.locale, /^[a-z]{2,3}-[A-Z]{2}$/, `${code}.locale`);
    assert.equal(typeof region.timeZone, "string");
    assert.ok(Array.isArray(region.shops), `${code}.shops must be an array`);
    for (const shop of region.shops) assert.ok(typeof shop === "string" && shop.trim(), `${code} shop name`);
    assert.ok(
      region.vatRate === null || (typeof region.vatRate === "number" && region.vatRate >= 0 && region.vatRate < 1),
      `${code}.vatRate`,
    );
    assert.equal(typeof region.vatIncluded, "boolean", `${code}.vatIncluded`);
    assert.ok(
      Number.isInteger(region.currencyFractionDigits) &&
        region.currencyFractionDigits >= 0 &&
        region.currencyFractionDigits <= 3,
      `${code}.currencyFractionDigits`,
    );
    assert.ok(Object.isFrozen(region) && Object.isFrozen(region.shops), `${code} must be frozen`);
  }
  // The two original markets have shops. SG/KR/JP are deliberately empty until their
  // scraper agents land the retailer lists; an empty array is the contract, not a typo.
  // Every market now has a retailer behind it; an empty list would render an empty shop
  // line and hide that the market prices against nothing.
  for (const code of ["fi", "id", "sg", "kr", "jp"]) {
    assert.ok(REGIONS[code].shops.length > 0, `${code}.shops must not be empty`);
  }
});

check("fi is EUR in fi-FI with the Finnish shops", () => {
  const fi = REGIONS.fi;
  assert.equal(fi.currency, "EUR");
  assert.equal(fi.locale, "fi-FI");
  assert.deepEqual([...fi.shops], ["Datatronic", "Jimms", "Proshop"]);
  assert.equal(fi.vatIncluded, true);
});

check("id is IDR in id-ID with the Indonesian shops and 11 % included PPN", () => {
  const id = REGIONS.id;
  assert.equal(id.currency, "IDR");
  assert.equal(id.locale, "id-ID");
  assert.deepEqual([...id.shops], ["Nanokomputer", "ELS.ID"]);
  assert.equal(id.vatRate, 0.11);
  assert.equal(id.vatIncluded, true);
  assert.equal(id.currencyFractionDigits, 0);
});

check("sg is SGD in en-SG with 9 % included GST", () => {
  const sg = REGIONS.sg;
  assert.equal(sg.currency, "SGD");
  assert.equal(sg.locale, "en-SG");
  assert.equal(sg.timeZone, "Asia/Singapore");
  assert.deepEqual([...sg.shops], ["PC Themes"]);
  assert.equal(sg.vatRate, 0.09);
  assert.equal(sg.vatIncluded, true);
  assert.equal(sg.currencyFractionDigits, 2);
});

check("kr is KRW in ko-KR with 10 % included VAT", () => {
  const kr = REGIONS.kr;
  assert.equal(kr.currency, "KRW");
  assert.equal(kr.locale, "ko-KR");
  assert.equal(kr.timeZone, "Asia/Seoul");
  assert.deepEqual([...kr.shops], ["Compuzone"]);
  assert.equal(kr.vatRate, 0.1);
  assert.equal(kr.vatIncluded, true);
  assert.equal(kr.currencyFractionDigits, 0);
});

check("jp is JPY in ja-JP with 10 % included consumption tax", () => {
  const jp = REGIONS.jp;
  assert.equal(jp.currency, "JPY");
  assert.equal(jp.locale, "ja-JP");
  assert.equal(jp.timeZone, "Asia/Tokyo");
  assert.deepEqual([...jp.shops], ["Dospara"]);
  assert.equal(jp.vatRate, 0.1);
  assert.equal(jp.vatIncluded, true);
  assert.equal(jp.currencyFractionDigits, 0);
});

check("regionOf returns the matching region, case- and space-insensitively", () => {
  assert.equal(regionOf("fi"), REGIONS.fi);
  assert.equal(regionOf("id"), REGIONS.id);
  assert.equal(regionOf("sg"), REGIONS.sg);
  assert.equal(regionOf("kr"), REGIONS.kr);
  assert.equal(regionOf("jp"), REGIONS.jp);
  assert.equal(regionOf(" ID "), REGIONS.id);
  assert.equal(regionOf(" SG "), REGIONS.sg);
  assert.equal(normalizeRegionCode(" Fi "), "fi");
});

check("regionOf falls back to fi for unknown, empty and non-string codes", () => {
  for (const bad of ["xx", "en", "", "   ", "constructor", "toString", "__proto__", null, undefined, 42, {}, []]) {
    assert.equal(regionOf(bad), REGIONS.fi, `regionOf(${JSON.stringify(bad) ?? String(bad)})`);
  }
});

check("isValidRegion accepts known codes only", () => {
  assert.equal(isValidRegion("fi"), true);
  assert.equal(isValidRegion("id"), true);
  assert.equal(isValidRegion("sg"), true);
  assert.equal(isValidRegion("kr"), true);
  assert.equal(isValidRegion("jp"), true);
  assert.equal(isValidRegion("ID"), true);
  assert.equal(isValidRegion("JP"), true);
  for (const bad of ["xx", "", null, undefined, "toString", "__proto__", 7]) {
    assert.equal(isValidRegion(bad), false, `isValidRegion(${String(bad)})`);
  }
});

check("regionShops renders the shop line", () => {
  assert.equal(regionShops("fi"), "Datatronic · Jimms · Proshop");
  assert.equal(regionShops("id"), "Nanokomputer · ELS.ID");
  // No shops wired up yet: an empty line, not "undefined".
  assert.equal(regionShops("sg"), "PC Themes");
  assert.equal(regionShops("kr"), "Compuzone");
  assert.equal(regionShops("jp"), "Dospara");
  assert.equal(regionShops("nope"), regionShops("fi"));
});

check("formatRegionDate uses the region locale and UTC calendar dates", () => {
  const date = "2025-01-31";
  assert.equal(formatRegionDate(date, "fi"), "31.1.2025");
  assert.equal(formatRegionDate(date, "id"), "31/1/2025");
  assert.equal(formatRegionDate(date, "sg"), "31/01/2025");
  assert.equal(formatRegionDate(date, "kr"), "2025. 1. 31.");
  assert.equal(formatRegionDate(date, "jp"), "2025/1/31");
  // Late-evening UTC must not roll over to the next day in a +2/+7/+8/+9 zone.
  assert.equal(formatRegionDate("2025-01-31T23:30:00Z", "fi"), "31.1.2025");
  assert.equal(formatRegionDate("2025-01-31T23:30:00Z", "sg"), "31/01/2025");
  assert.equal(formatRegionDate("2025-01-31T23:30:00Z", "jp"), "2025/1/31");
  assert.equal(formatRegionDate(date, "xx"), formatRegionDate(date, "fi"));
  assert.equal(formatRegionDate("not a date", "fi"), "");
  assert.equal(formatRegionDate(new Date("2025-12-01T00:00:00Z"), "id"), "1/12/2025");
});

check("lib/regions.js stays dependency-free and pure", () => {
  const source = readFileSync(new URL("../lib/regions.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^\s*import\s/m, "regions.js must not import anything");
  assert.doesNotMatch(source, /\brequire\s*\(/, "regions.js must not use require");
  assert.doesNotMatch(source, /\bfrom\s+["']/, "regions.js must not re-export from a module");
});

console.log(`\n${checks} checks passed`);
