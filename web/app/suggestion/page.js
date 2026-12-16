import { getBuild } from "@/lib/api";
import { DEFAULT_REGION, isValidRegion, normalizeRegionCode } from "@/lib/regions";
import { GAMES } from "@/mock/build";
import { COMPONENTS, marketHasCatalogue } from "@/lib/catalog";
import { t } from "@/strings";
import BuildResultView, { BackLink } from "@/components/BuildResultView";

// Rendered blocking on the server: the build comes from the local engine, so there is no
// stream to wait for. A Suspense fallback here only shows "Lasketaan kokoonpanoa…" until the
// whole page resolves, which on a direct load is the entire response — the trap QA saw.
// `instant = false` (Cache Components) is the documented way to say "this route renders
// blocking": without it Next refuses the prerender because searchParams sit outside Suspense.
export const instant = false;

export default async function BuildPage({ searchParams }) {
  // Next 16 resolves searchParams to an object, but a page rendered without any query
  // (or by a test harness) can hand over undefined — never read a field off that.
  const params = (await searchParams) ?? {};
  // Which country the build is for. Defaults to Finland; the engine falls back too, so a
  // hand-edited URL cannot produce an unscoped build.
  const requested = typeof params.market === "string" ? params.market.trim() : "";
  const market = isValidRegion(requested) ? normalizeRegionCode(requested) : DEFAULT_REGION;

  return (
    <>
      <BackLink market={market} />
      <BuildResult params={params} market={market} />
    </>
  );
}

// Fetches on the server; BuildResultView renders it in the user's language.
async function BuildResult({ params, market }) {
  const budget = Number(params.budget) || 1000;
  const game = params.game || "cs2";
  const exclude = (params.exclude || "").split(",").filter((c) => c in t.categories);
  const keep = componentsFromIds(params.keep);
  const own = componentsFromIds(params.own);
  const gameName = GAMES.find((g) => g.id === game)?.name ?? game;

  const build = await getBuild({ components: COMPONENTS, budget, game, exclude, keep, own, market });
  // "No build at any price" in a country whose catalogue is not the verified Finnish one
  // means the market has no usable catalogue, not that the budget is too small (that case
  // still carries cheapestCents). Only Finland can promise a verified no-build result.
  const noBuildAtAnyPrice = build.status === "noBuild" && build.cheapestCents === null;
  const catalogueAvailable = marketHasCatalogue(market) && !(noBuildAtAnyPrice && market !== DEFAULT_REGION);

  // Budget too small: the same search at the price of the cheapest build that works (whole
  // euros, rounded up, so it fits), keeping the chosen and owned parts.
  let minimumHref = null;
  if (build.status === "noBuild" && build.cheapestCents !== null) {
    minimumHref = sameSearch(params, { budget: String(Math.ceil(build.cheapestCents / 100)) });
  }

  // A market with no verified catalogue cannot show a build at any budget. Offer the same
  // search priced in Finland instead of a dead end.
  const finlandHref = sameSearch(params, { budget: String(budget), market: DEFAULT_REGION });

  return (
    <BuildResultView
      build={build}
      market={market}
      game={game}
      gameName={gameName}
      exclude={exclude}
      kept={keep.map((c) => c.category)}
      minimumHref={minimumHref}
      catalogueAvailable={catalogueAvailable}
      finlandHref={finlandHref}
    />
  );
}

// The same search with some fields replaced. `market` always has a value (the default when
// the URL has none), unlike the raw params entry, so a retry is always priced in one country.
function sameSearch(params, overrides) {
  const next = new URLSearchParams();
  for (const key of ["budget", "game", "exclude", "keep", "own"]) if (params[key]) next.set(key, params[key]);
  for (const [key, value] of Object.entries(overrides)) next.set(key, value);
  return `/suggestion?${next}`;
}

// How many parts of one category a build can hold (the builder allows four drives).
const MAX_PER_CATEGORY = { storage: 4 };

// `keep` / `own` in the URL: ids of catalogue parts the user chose in the builder, to buy
// (keep) or already owned (own). Unknown ids are dropped. One part per slot, except drives:
// up to four, and the same id may repeat (two identical SSDs).
function componentsFromIds(param) {
  const kept = [];
  for (const id of (param || "").split(",").filter(Boolean)) {
    const component = COMPONENTS.find((c) => c.id === id);
    if (!component) continue;
    const already = kept.filter((c) => c.category === component.category).length;
    if (already < (MAX_PER_CATEGORY[component.category] ?? 1)) kept.push(component);
  }
  return kept;
}
