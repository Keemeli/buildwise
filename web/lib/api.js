import benchmarks from "@/data/benchmarks.json";
import { cheapestOffer } from "@/lib/catalog-shared";
import { DEFAULT_MARKET, cheapestListingForMarket } from "@/lib/markets";
import { formatPrice, toMinorUnits } from "@/lib/currency";
import { regionOf } from "@/lib/regions";
import { recommendBuild } from "@/lib/recommend";
import { t } from "@/strings";

// Resolutions of a build's FPS rows. `id` matches the row's `resolution`; `label` is shown
// (language-neutral). The search does not ask for a resolution: every build shows FPS at all three.
export const RESOLUTIONS = [
  { id: "1080p", label: "1080p" },
  { id: "1440p", label: "2K (1440p)" },
  { id: "4K", label: "4K" },
];

export function resolutionLabel(id) {
  return RESOLUTIONS.find((r) => r.id === id)?.label ?? id;
}

// A catalogue component (lib/catalog.js) as a row of a build: its cheapest offer in the
// market the build is for. Falls back to the global cheapest for an owned part, whose price
// is 0 anyway, so a part the user already has still gets a label.
function partRow(component, market = DEFAULT_MARKET) {
  const offer = cheapestListingForMarket(component, market) ?? cheapestOffer(component);
  return {
    id: component.id, // catalogue id: lets "Edit in builder" carry the part over
    category: component.category,
    name: component.name,
    // For the readable label (lib/labels.js) and the FPS estimate (the GPU's chipset)
    brand: component.brand,
    model: component.model,
    specs: component.specs,
    priceCents: offer.priceCents,
    shop: offer.shop,
    url: offer.url,
    image: component.image ?? null,
  };
}

// A part the user already has: shown in the build at 0 €, not bought from a shop.
function ownedRow(component, market = DEFAULT_MARKET) {
  return { ...partRow(component, market), kept: false, owned: true, priceCents: 0 };
}

// The recommended build for a budget and a game (lib/recommend.js), as result-page rows.
// Server only: `components` is the catalogue (lib/catalog.js COMPONENTS).
// exclude: categories the user already owns. Not bought, so not in the budget.
// keep: catalogue components the user has chosen to buy (e.g. the graphics card they want).
//   They stay in the build and are paid from the budget; the engine fills the other slots.
// own: owned parts whose model is known. In the build at 0 €.
// market: the market the build is for ("fi" by default); prices and availability come from it.
export async function getBuild({ components, budget, game, exclude = [], keep = [], own = [], market = DEFAULT_MARKET }) {
  // `budget` is written in the market's own major units (1200 EUR, 20 000 000 IDR,
  // 2 000 000 JPY). Prices are minor units, so the conversion has to follow the currency's
  // scale — multiplying by 100 would turn a ¥2 000 000 budget into ¥200 000 000.
  const { currency } = regionOf(market);
  const budgetCents = toMinorUnits(budget, currency) ?? 0;
  const result = recommendBuild({ components, benchmarks, budgetCents, game, exclude, keep, own, market });
  if (result.status !== "ok") return { ...result, parts: [], budgetCents, game, exclude };

  const parts = result.picks.map(({ component, role }) =>
    role === "owned" ? ownedRow(component, market) : { ...partRow(component, market), kept: role === "kept" },
  );
  return { ...result, parts, budgetCents, game, exclude };
}

// `locale` decides the number format (1 234,50 € vs €1,234.50); pass `t.locale` from useT().
// A price in the market's own currency: euros in Finland, rupiah in Indonesia, dollars in
// Singapore, won in Korea, yen in Japan. Prices in the catalogue are already in the market's
// minor units, so this formats rather than converts — showing a Jakarta price in euros
// would quote a number no Indonesian shop ever asked for.
export function formatMoney(minorUnits, market = DEFAULT_MARKET, locale = t.locale) {
  const { currency } = regionOf(market);
  return formatPrice(minorUnits, currency, locale) ?? formatEuros(minorUnits, locale);
}

export function formatEuros(cents, locale = t.locale) {
  return (cents / 100).toLocaleString(locale, { style: "currency", currency: "EUR" });
}
