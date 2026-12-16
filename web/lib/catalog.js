// Component catalog, read from the normaliser output.
//
// Source: data/normalised/components.json (made by scraper/normalise.py).
// The web app reads its own copy in web/data/components.json, because Vercel only
// deploys the web/ folder. Copy the file there after running the normaliser.
//
// Server only: importing this from a client component would put the whole 3 MB
// catalogue in the page's JavaScript. Client code uses lib/catalog-shared.js and
// fetches parts per category from /catalog/<category>.

import "server-only";
import raw from "@/data/components.json";
import { SLOTS, chipsetKey, cheapestOffer } from "./catalog-shared";
import { DEFAULT_MARKET, listingsForMarket } from "./markets";
import { boardSize } from "./facets";

export { SLOTS, chipsetKey, cheapestOffer };

export const CATALOG_META = {
  generatedAt: raw.generated_at,
  source: raw.source,
};

// Board sizes, smallest first. The shops write them in many ways ("mikro ATX", "Mini ITX",
// "Laajennettu ATX"); boardSize() (lib/facets.js) turns each into one of these.
const BOARD_ORDER = ["Mini-ITX", "Micro-ATX", "ATX", "E-ATX"];
const canonicalBoard = (value) => {
  const size = boardSize(value);
  return BOARD_ORDER.includes(size) ? size : null;
};

// The board sizes a case takes, for compat.js (case.specs.form_factors). A case lists the
// largest size it takes, and every smaller standard board uses the same mounting holes, so
// an ATX case takes Micro-ATX and Mini-ITX too.
function caseBoardSizes(supported) {
  const sizes = (Array.isArray(supported) ? supported : [supported]).map(canonicalBoard).filter(Boolean);
  if (sizes.length === 0) return null;
  const largest = Math.max(...sizes.map((s) => BOARD_ORDER.indexOf(s)));
  return BOARD_ORDER.slice(0, largest + 1);
}

// Shop + shop's own product id. Jimms listings carry no external_id, so the product
// URL stands in; without it every Jimms part shared the id "jimms-none", and the
// picker list (keyed by id) showed the wrong rows. Replace with the MPN once the
// normaliser provides it.
function componentId(listing) {
  const ref = listing.external_id ?? listing.url?.replace(/^https?:\/\/[^/]+\//, "");
  return `${listing.shop}-${ref}`.toLowerCase();
}

function toComponent(c) {
  const first = c.listings[0];
  const specs = { ...c.specs };
  if (c.category === "motherboard" && specs.form_factor) {
    specs.form_factor = canonicalBoard(specs.form_factor) ?? specs.form_factor;
  }
  if (c.category === "case") {
    specs.form_factors = caseBoardSizes(specs.supported_motherboards);
  }

  return {
    id: componentId(first),
    category: c.category,
    brand: c.brand,
    model: c.model,
    name: c.raw_name, // shown exactly as the shop writes it, never translated
    specs,
    image: c.image ?? null, // shop's product photo URL, loaded straight from the shop
    offers: c.listings
      .filter((l) => l.price_cents != null)
      .map((l) => ({
        shop: l.shop,
        priceCents: l.price_cents,
        inStock: l.in_stock ?? null,
        url: l.url,
        // Which market this listing was scraped for, and the currency its price is in.
        // The engine filters on `market` (lib/markets.js); a listing without a tag is a
        // legacy Finnish one.
        market: l.market ?? null,
        currency: l.currency ?? null,
      })),
  };
}

// Ids must be unique: React keys the picker list by id.
function uniqueIds(components) {
  const seen = new Map();
  for (const c of components) {
    const n = seen.get(c.id) ?? 0;
    seen.set(c.id, n + 1);
    if (n > 0) c.id = `${c.id}-${n + 1}`;
  }
  return components;
}

// Parts that can never go into a desktop PC, so BuildWise does not list them at all: laptop
// (SO-DIMM) memory. The shops file them under memory, so the scraped data has them.
// TODO: drop them in the normaliser (scraper/pipeline/category_guard.py) and remove this.
// Laptop memory is spotted by its form factor ("SO-DIMM" / "SODIMM") or, when the data sheet
// has none, by the name: "SO-DIMM", Kingston's "SO-DDR5", ADATA's AD4S/AD5S part numbers.
const LAPTOP_MEMORY_NAME = /\bSO-?DIMM\b|\bSO-DDR\d|\bAD[45]S\d{3,}/i;
function fitsDesktop(c) {
  if (c.category !== "memory") return true;
  return !(/^SO-?DIMM$/i.test(c.specs.form_factor ?? "") || LAPTOP_MEMORY_NAME.test(c.raw_name ?? ""));
}

export const COMPONENTS = uniqueIds(
  raw.components.map(toComponent).filter((c) => c.offers.length > 0 && fitsDesktop(c)),
);

// Shops in the whole catalogue, for display: "Datatronic · ELS.ID · Jimms". The landing
// page must not use this (it is Finnish-only); it uses regionShops("fi") instead.
export const SHOPS = [...new Set(COMPONENTS.flatMap((c) => c.offers.map((o) => o.shop)))].sort().join(" · ");

export function componentsIn(category) {
  return COMPONENTS.filter((c) => c.category === category);
}

// Parts the catalogue can price in `market` (lib/markets.js decides which listings count).
// The landing page counts these, not every listing: "11 178 parts" must mean the Finnish
// catalogue it is actually quoting prices from, not every market the scraper has touched.
export function marketParts(market = DEFAULT_MARKET) {
  return COMPONENTS.filter((c) => listingsForMarket(c, market).length > 0);
}

export function marketPartCount(market = DEFAULT_MARKET) {
  return marketParts(market).length;
}

// The categories a recommendation needs; without any one of them no build exists.
const REQUIRED_CATEGORIES = ["cpu", "gpu", "motherboard", "memory", "storage", "psu", "case"];

// Whether `market` has a catalogue the engine can actually build from: every required
// category has a priced part, and at least one part carries specs. Indonesia, for example,
// has 148 priced listings but no specs at all, and Singapore/Korea/Japan have no listings
// yet — all three must say "no verified parts", not "your budget is too small".
export function marketHasCatalogue(market = DEFAULT_MARKET) {
  const parts = marketParts(market);
  if (parts.length === 0) return false;
  const categories = new Set(parts.map((c) => c.category));
  if (REQUIRED_CATEGORIES.some((category) => !categories.has(category))) return false;
  return parts.some((c) => c.specs && Object.keys(c.specs).length > 0);
}
