import { Suspense } from "react";
import { getBuild } from "@/lib/api";
import { DEFAULT_REGION } from "@/lib/regions";
import { GAMES } from "@/mock/build";
import { COMPONENTS } from "@/lib/catalog";
import { t } from "@/strings";
import BuildResultView, { BackLink, LoadingCard } from "@/components/BuildResultView";

export default function BuildPage({ searchParams }) {
  return (
    <>
      <BackLink />
      <Suspense fallback={<LoadingCard />}>
        <BuildResult searchParams={searchParams} />
      </Suspense>
    </>
  );
}

// Fetches on the server; BuildResultView renders it in the user's language.
async function BuildResult({ searchParams }) {
  // Next 16 resolves searchParams to an object, but a page rendered without any query
  // (or by a test harness) can hand over undefined — never read a field off that.
  const params = (await searchParams) ?? {};
  // Which country the build is for. Defaults to Finland; the engine falls back too, so a
  // hand-edited URL cannot produce an unscoped build.
  const market = typeof params.market === "string" && params.market.trim() ? params.market.trim().toLowerCase() : DEFAULT_REGION;
  const budget = Number(params.budget) || 1000;
  const game = params.game || "cs2";
  const exclude = (params.exclude || "").split(",").filter((c) => c in t.categories);
  const keep = componentsFromIds(params.keep);
  const own = componentsFromIds(params.own);
  const gameName = GAMES.find((g) => g.id === game)?.name ?? game;

  const build = await getBuild({ components: COMPONENTS, budget, game, exclude, keep, own, market });

  // Budget too small: the same search at the price of the cheapest build that works (whole
  // euros, rounded up, so it fits), keeping the chosen and owned parts.
  let minimumHref = null;
  if (build.status === "noBuild" && build.cheapestCents !== null) {
    const next = new URLSearchParams();
    // The retry must price the same country: `market` always has a value (the default when
    // the URL has none), unlike the raw params entry.
    next.set("market", market);
    next.set("game", game);
    for (const key of ["exclude", "keep", "own"]) if (params[key]) next.set(key, params[key]);
    next.set("budget", String(Math.ceil(build.cheapestCents / 100)));
    minimumHref = `/suggestion?${next}`;
  }

  return (
    <BuildResultView
      build={build}
      market={market}
      game={game}
      gameName={gameName}
      exclude={exclude}
      kept={keep.map((c) => c.category)}
      minimumHref={minimumHref}
    />
  );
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
