// Behaviour checks for lib/market-filter.js. Run: node scripts/check-market-filter.mjs
// Plain node, no test framework: this file must stay runnable in CI with only node.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { REGION_CODES } from "../lib/regions.js";
import {
  marketsForShopLine,
  componentAvailableIn,
  filterByMarket,
} from "../lib/market-filter.js";

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}

// Synthetic rows, shaped like the client catalogue's `offers` and the normaliser's
// `listings` (which is where the market tag lives).
const CARD_SG = {
  id: "gpu-sg",
  category: "gpu",
  offers: [{ shop: "PC Themes", market: "sg", priceCents: 189900 }],
};
const CARD_FI_ID = {
  id: "cpu-fi-id",
  category: "cpu",
  offers: [
    { shop: "Datatronic", market: "fi", priceCents: 24900 },
    { shop: "Nanokomputer", market: "id", priceCents: 899000 },
  ],
};
// No `market` anywhere: a pre-tag row, Finnish by construction.
const CARD_NO_MARKET = {
  id: "case-no-market",
  category: "case",
  offers: [{ shop: "Jimms", priceCents: 6190 }],
};
// No market and no listings at all — the row that must never be dropped.
const CARD_BARE = { id: "psu-bare", category: "psu" };

const ALL = [CARD_SG, CARD_FI_ID, CARD_NO_MARKET, CARD_BARE];

// What a component says about itself, independently of the helper under test.
function declaredMarkets(component) {
  if (component.market) return [component.market];
  const offers = component.offers ?? [];
  return offers.length === 0 ? ["fi"] : marketsForShopLine(offers);
}

check("a part sold only in SG is visible only in SG", () => {
  assert.equal(componentAvailableIn(CARD_SG, "sg"), true);
  for (const code of ["fi", "id", "kr", "jp"]) {
    assert.equal(componentAvailableIn(CARD_SG, code), false, `sg-only in ${code}`);
  }
});

check("a part sold in FI and ID is never dropped from either market", () => {
  assert.equal(componentAvailableIn(CARD_FI_ID, "fi"), true);
  assert.equal(componentAvailableIn(CARD_FI_ID, "id"), true);
  for (const code of ["sg", "kr", "jp"]) {
    assert.equal(componentAvailableIn(CARD_FI_ID, code), false, `fi/id part in ${code}`);
  }
});

check("a row with no market field stays in the default market, not dropped", () => {
  assert.equal(componentAvailableIn(CARD_NO_MARKET, "fi"), true);
  assert.equal(componentAvailableIn(CARD_NO_MARKET, "id"), false);
  assert.equal(componentAvailableIn(CARD_BARE, "fi"), true, "bare row must not disappear");
  assert.equal(componentAvailableIn(CARD_BARE, "sg"), false);
});

check("no market sees a part whose listings are all elsewhere", () => {
  for (const code of REGION_CODES) {
    for (const component of filterByMarket(ALL, code)) {
      assert.ok(
        declaredMarkets(component).includes(code),
        `${component.id} appeared in ${code} without a listing there`,
      );
    }
  }
});

check("filterByMarket keeps the market's parts, in the original order", () => {
  assert.deepEqual(filterByMarket(ALL, "sg").map((c) => c.id), ["gpu-sg"]);
  assert.deepEqual(filterByMarket(ALL, "fi").map((c) => c.id), [
    "cpu-fi-id",
    "case-no-market",
    "psu-bare",
  ]);
  assert.deepEqual(filterByMarket(ALL, "id").map((c) => c.id), ["cpu-fi-id"]);
  assert.deepEqual(filterByMarket(ALL, "kr").map((c) => c.id), []);
  assert.deepEqual(filterByMarket(ALL, "jp").map((c) => c.id), []);
});

check("every market keeps exactly the rows that name it", () => {
  for (const code of REGION_CODES) {
    const expected = ALL.filter((c) => declaredMarkets(c).includes(code)).map((c) => c.id);
    assert.deepEqual(filterByMarket(ALL, code).map((c) => c.id), expected, code);
  }
});

check("filterByMarket never mutates the caller's list and returns a new array", () => {
  const before = ALL.slice();
  const result = filterByMarket(ALL, "fi");
  assert.notEqual(result, ALL);
  assert.deepEqual(ALL, before);
  assert.equal(ALL.length, 4);
});

check("listing order does not change the answer", () => {
  const reversed = { id: "cpu-fi-id-reversed", offers: [...CARD_FI_ID.offers].reverse() };
  assert.equal(componentAvailableIn(reversed, "fi"), true);
  assert.equal(componentAvailableIn(reversed, "id"), true);
  assert.equal(componentAvailableIn(reversed, "sg"), false);
});

check("an explicit component market beats its listings", () => {
  const badged = { id: "gpu-id", market: "id", offers: [{ market: "fi", shop: "Datatronic" }] };
  assert.equal(componentAvailableIn(badged, "id"), true);
  assert.equal(componentAvailableIn(badged, "fi"), false);
});

check("market codes are trimmed and case-insensitive; junk is not a market", () => {
  assert.equal(componentAvailableIn(CARD_SG, " SG "), true);
  assert.equal(componentAvailableIn({ id: "x", market: "SG" }, "sg"), true);
  assert.equal(componentAvailableIn({ id: "x", offers: [{ market: " ID " }] }, "id"), true);
  // An unknown code falls back to the default market, like regionOf().
  assert.equal(componentAvailableIn(CARD_SG, "xx"), false);
  assert.equal(componentAvailableIn(CARD_BARE, "xx"), true);
  // An unusable tag is no tag: the row is Finnish, not "constructor".
  assert.equal(componentAvailableIn({ id: "x", market: "constructor" }, "fi"), true);
  assert.equal(componentAvailableIn({ id: "x", market: "constructor" }, "sg"), false);
});

check("marketsForShopLine reads the tag, defaults untagged rows to fi", () => {
  assert.deepEqual(marketsForShopLine([{ market: "sg" }]), ["sg"]);
  assert.deepEqual(marketsForShopLine([{ market: "fi" }, { market: "id" }]), ["fi", "id"]);
  assert.deepEqual(marketsForShopLine([{ market: "id" }, { market: "fi" }, { market: "ID" }]), ["fi", "id"]);
  assert.deepEqual(marketsForShopLine([{ shop: "Datatronic" }]), ["fi"]);
  assert.deepEqual(marketsForShopLine([{ market: "xx" }, { market: "" }]), ["fi"]);
  // Shape tolerance: a single listing, stray entries, and nothing at all.
  assert.deepEqual(marketsForShopLine({ market: "kr" }), ["kr"]);
  assert.deepEqual(marketsForShopLine([null, "fi", 7, { market: "jp" }]), ["jp"]);
  assert.deepEqual(marketsForShopLine([]), []);
  assert.deepEqual(marketsForShopLine(null), []);
  assert.deepEqual(marketsForShopLine(undefined), []);
});

check("filterByMarket tolerates a missing list, empty list and bad rows", () => {
  assert.deepEqual(filterByMarket(null, "fi"), []);
  assert.deepEqual(filterByMarket([], "fi"), []);
  assert.deepEqual(filterByMarket("nope", "fi"), []);
  assert.equal(componentAvailableIn(null, "fi"), false);
  assert.equal(componentAvailableIn(undefined, "fi"), false);
  assert.deepEqual(filterByMarket([null, CARD_BARE], "fi"), [CARD_BARE]);
});

check("lib/market-filter.js stays React-free and dependency-free beyond the market table", () => {
  const source = readFileSync(new URL("../lib/market-filter.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /\bfrom\s+["']react["']/);
  assert.doesNotMatch(source, /\brequire\s*\(/);
  const imports = [...source.matchAll(/^\s*import\s[\s\S]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  assert.deepEqual(imports, ["./regions.js"]);
});

console.log(`\n${checks} checks passed`);
