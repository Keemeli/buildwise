import benchmarks from "@/data/benchmarks.json";
import { cheapestOffer } from "@/lib/catalog-shared";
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

// A catalogue component (lib/catalog.js) as a row of a build: its cheapest offer.
function partRow(component) {
  const offer = cheapestOffer(component);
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
function ownedRow(component) {
  return { ...partRow(component), kept: false, owned: true, priceCents: 0 };
}

// The recommended build for a budget and a game (lib/recommend.js), as result-page rows.
// Server only: `components` is the catalogue (lib/catalog.js COMPONENTS).
// exclude: categories the user already owns. Not bought, so not in the budget.
// keep: catalogue components the user has chosen to buy (e.g. the graphics card they want).
//   They stay in the build and are paid from the budget; the engine fills the other slots.
// own: owned parts whose model is known. In the build at 0 €.
export async function getBuild({ components, budget, game, exclude = [], keep = [], own = [] }) {
  const budgetCents = budget * 100;
  const result = recommendBuild({ components, benchmarks, budgetCents, game, exclude, keep, own });
  if (result.status !== "ok") return { ...result, parts: [], budgetCents, game, exclude };

  const parts = result.picks.map(({ component, role }) =>
    role === "owned" ? ownedRow(component) : { ...partRow(component), kept: role === "kept" },
  );
  return { ...result, parts, budgetCents, game, exclude };
}

// `locale` decides the number format (1 234,50 € vs €1,234.50); pass `t.locale` from useT().
export function formatEuros(cents, locale = t.locale) {
  return (cents / 100).toLocaleString(locale, { style: "currency", currency: "EUR" });
}
