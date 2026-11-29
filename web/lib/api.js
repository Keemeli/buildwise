import { mockBuild } from "@/mock/build";
import { FPS_BASELINE, PERF_BY_CHIPSET } from "@/mock/fps";
import { SLOTS, cheapestOffer, chipsetKey } from "@/lib/catalog-shared";
import { t } from "@/strings";

// When the Express API is ready, set this in .env.local, e.g.
//   API_URL=http://localhost:4000
// Until then, mock data is returned.
const API_URL = process.env.API_URL;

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
function keptRow(component) {
  const offer = cheapestOffer(component);
  return {
    id: component.id, // catalogue id: lets "Edit in builder" carry the part over
    category: component.category,
    name: component.name,
    priceCents: offer.priceCents,
    shop: offer.shop,
    url: offer.url,
    image: component.image ?? null,
    kept: true,
  };
}

// A part the user already has: shown in the build at 0 €, not bought from a shop.
function ownedRow(component) {
  return { ...keptRow(component), kept: false, owned: true, priceCents: 0 };
}

const SLOT_ORDER = SLOTS.map((s) => s.category);

// Owned rows join the build in slot order (stable sort: drives keep their order).
function withOwned(parts, own) {
  if (own.length === 0) return parts;
  const rank = (p) => SLOT_ORDER.indexOf(p.category);
  return [...parts, ...own.map(ownedRow)].sort((a, b) => rank(a) - rank(b));
}

// exclude: categories the user already owns. Not bought, so not in the budget.
// keep: catalogue components the user has chosen to buy (e.g. the graphics card they want).
//   They stay in the build and are paid from the budget; the engine fills the other slots.
// own: owned parts whose model is known. Listed in the build at 0 €; the engine never sees
//   them (their slots are already in `exclude`).
export async function getBuild({ budget, game, exclude = [], keep = [], own = [] }) {
  if (!API_URL) {
    // Mock data, using the budget and game the user entered. Kept parts replace the mock
    // part of their slot (all of them: up to four drives); otherwise owned slots are left
    // out. The real engine will also spend the rest of the budget around the kept parts.
    const keptBy = {};
    for (const c of keep) (keptBy[c.category] ??= []).push(c);
    const bought = mockBuild.parts.flatMap((p) => {
      if (keptBy[p.category]) return keptBy[p.category].map(keptRow);
      return exclude.includes(p.category) ? [] : [p];
    });
    const parts = withOwned(bought, own);
    const totalCents = parts.reduce((sum, p) => sum + p.priceCents, 0);
    // With a chosen graphics card, the FPS estimate follows that card (same mock model as the builder).
    const gpu = keptBy.gpu?.[0];
    const perf = gpu ? PERF_BY_CHIPSET[chipsetKey(gpu.specs?.chipset)] : undefined;
    const fps =
      perf && FPS_BASELINE[game]
        ? FPS_BASELINE[game].map((row) => ({ ...row, min: Math.round(row.min * perf), max: Math.round(row.max * perf) }))
        : mockBuild.fps;
    return { ...mockBuild, parts, fps, totalCents, budgetCents: budget * 100, game, exclude };
  }

  const params = new URLSearchParams({ budget: String(budget), game });
  if (exclude.length > 0) params.set("exclude", exclude.join(","));
  if (keep.length > 0) params.set("keep", keep.map((c) => c.id).join(","));
  const res = await fetch(`${API_URL}/api/build?${params}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }
  const build = await res.json();
  return { ...build, parts: withOwned(build.parts, own) };
}

// `locale` decides the number format (1 234,50 € vs €1,234.50); pass `t.locale` from useT().
export function formatEuros(cents, locale = t.locale) {
  return (cents / 100).toLocaleString(locale, { style: "currency", currency: "EUR" });
}
