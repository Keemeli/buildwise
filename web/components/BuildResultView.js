"use client";

import Link from "next/link";
import { formatEuros, formatMoney, resolutionLabel } from "@/lib/api";
import { useT } from "@/lib/locale";
import { DEFAULT_REGION, isValidRegion, normalizeRegionCode } from "@/lib/regions";
import PartsTable from "@/components/PartsTable";
import FpsChart from "@/components/FpsChart";
import { partNames } from "@/lib/part-names";
import { encodeResultBuild } from "@/lib/build-link";
import benchmarks from "@/data/benchmarks.json";
import { DEFAULT_RAM_GB, estimateFps } from "@/lib/fps-model";
import { MIN_FPS, PRESET } from "@/lib/recommend";
import { benchmarkSource, gpuIndexFor, optionsFor, tableForGame } from "@/lib/benchmarks";

// Texts of the budget-search result page. The data is fetched on the server
// (app/suggestion/page.js); this part only renders it in the chosen language.

export function BackLink({ market = DEFAULT_REGION }) {
  const t = useT();
  // Back to the search form, still in the country the build was priced in: dropping
  // ?market= here sends a Jakarta build back to a Finnish front page.
  const code = isValidRegion(market) ? normalizeRegionCode(market) : DEFAULT_REGION;
  const href = code === DEFAULT_REGION ? "/" : `/?market=${code}`;
  return (
    <Link href={href} className="back">
      {t.result.changeSearch}
    </Link>
  );
}

export function LoadingCard() {
  const t = useT();
  return <div className="card loading">{t.result.loading}</div>;
}

// `kept`: categories of the parts the user chose to keep (from the builder); in the budget.
// `game`: the game's id, carried to the builder by "Edit in builder".
// `minimumHref`: when the budget is too small, the same search at the cheapest working budget.
// `catalogueAvailable`: false for a market with no verified parts (no build exists at any
//   budget), which must not be reported as a budget problem.
// `finlandHref`: the same search priced in Finland, offered when the market has no catalogue.
export default function BuildResultView({
  build,
  game,
  gameName,
  exclude,
  kept = [],
  minimumHref = null,
  market = "fi",
  catalogueAvailable = true,
  finlandHref = null,
}) {
  const t = useT();

  // The engine returns reasons and notes as { code, params }; params ending in "Cents" are
  // amounts, shown in the chosen language's currency format.
  const text = (group, { code, params }) => {
    const shown = Object.fromEntries(
      Object.entries(params).map(([key, value]) =>
        key.endsWith("Cents") ? [key.slice(0, -5), formatMoney(value, market, t.locale)] : [key, value],
      ),
    );
    if (code === "upgrades") shown.upgrades = params.upgrades.map((u) => t.result.upgradeNames[u]).join(", ");
    return t.result[group][code]?.(shown) ?? code;
  };

  if (build.status === "noBuild") {
    // No catalogue for this country is not a budget problem: saying "no build reaches
    // 60 fps with the chosen parts" would claim a search that never happened.
    if (!catalogueAvailable) {
      return (
        <>
          <h1>
            {gameName} · {formatMoney(build.budgetCents, market, t.locale)}
          </h1>
          <div className="card">
            <p>{t.result.noMarketCatalogue({ country: t.countries[market] ?? market })}</p>
            {finlandHref && (
              <Link href={finlandHref} className="button">
                {t.result.showFinland}
              </Link>
            )}
          </div>
        </>
      );
    }
    return (
      <>
        <h1>
          {gameName} · {formatMoney(build.budgetCents, market, t.locale)}
        </h1>
        <div className="card">
          <p>
            {build.cheapestCents === null
              ? t.result.noBuildAtAll({ fps: MIN_FPS })
              : kept.length > 0
                ? t.result.noBuildWithKept({ amount: formatMoney(build.cheapestCents, market, t.locale) })
                : t.result.noBuild({ fps: MIN_FPS, amount: formatMoney(build.cheapestCents, market, t.locale) })}
          </p>
          {minimumHref && (
            <Link href={minimumHref} className="button">
              {t.result.showMinimum(formatMoney(Math.ceil(build.cheapestCents / 100) * 100, market, t.locale))}
            </Link>
          )}
        </div>
      </>
    );
  }

  const leftover = build.budgetCents - build.totalCents;

  // FPS from the build's GPU, with the builder's benchmark model and the preset the engine
  // chose the build by (lib/recommend.js PRESET): no invented numbers. A GPU outside the
  // index gets no estimate.
  const gpu = build.parts.find((p) => p.category === "gpu");
  const gpuIndex = gpu?.specs ? gpuIndexFor(gpu, benchmarks) : null;
  const gameOptions = optionsFor(benchmarks, game);
  const preset = PRESET;
  const source = benchmarkSource(benchmarks);
  const estimates = gpuIndex
    ? gameOptions.resolutions.map((res) => ({
        res,
        ...estimateFps({
          table: tableForGame(benchmarks, game),
          game,
          resolution: res,
          preset,
          ramGb: DEFAULT_RAM_GB,
          gpuIndex: gpuIndex[res] ?? null,
        }),
      }))
    : [];
  const headline = estimates.find((e) => e.avg);
  const fpsRows = headline
    ? estimates.map((e) => ({ label: `${e.res} · ${t.fps.settings[preset] ?? preset}`, avg: e.avg, low: e.low1 }))
    : null;

  return (
    <>
      <h1>
        {gameName} · {formatMoney(build.budgetCents, market, t.locale)}
      </h1>
      {kept.length > 0 && <p className="muted">{t.result.keptParts(partNames(kept, t))}</p>}
      {exclude.length > 0 && (
        <p className="muted">{t.result.ownedParts(exclude.map((c) => t.categories[c]))}</p>
      )}

      <div className="summary">
        <div className="card stat">
          <span className="stat-label">{t.result.totalPrice}</span>
          <span className="stat-value">{formatMoney(build.totalCents, market, t.locale)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">{t.result.leftInBudget}</span>
          <span className="stat-value">{formatMoney(leftover, market, t.locale)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">{t.result.fpsAt(resolutionLabel(headline?.res ?? "1080p"))}</span>
          <span className="stat-value">{headline?.avg ?? "—"}</span>
        </div>
      </div>

      {(build.reasons?.length > 0 || build.notes?.length > 0) && (
        <section className="card">
          <h2>{t.result.why}</h2>
          <ul className="notes">
            {build.reasons.map((r) => (
              <li key={r.code}>{text("reasons", r)}</li>
            ))}
            {build.notes.map((n) => (
              <li key={n.code}>{text("notes", n)}</li>
            ))}
          </ul>
          {build.reasons.length > 0 && <p className="muted small">{t.result.reasonsBasis}</p>}
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <h2>{t.result.components}</h2>
          <Link href={`/builder?b=${encodeResultBuild({ parts: build.parts, exclude, game })}&market=${market}`} className="button button-secondary small-button">
            {t.result.editInBuilder}
          </Link>
        </div>
        <p className="muted small">{t.result.editInBuilderHint}</p>
        <PartsTable parts={build.parts} market={market} />
      </section>

      <section className="card">
        <h2>{t.result.fpsEstimate}</h2>
        {fpsRows ? (
          <>
            <p className="fps-headline">
              <span>
                {t.fps.average}: <strong>{headline.avg}</strong>
              </span>
              <span>
                {t.fps.low1}: <strong>{headline.low1 ?? "—"}</strong>
              </span>
            </p>
            {headline.low1 === null && <p className="muted small">{t.fps.noLow}</p>}
            <FpsChart rows={fpsRows} />
            {headline.cpuBound && <p className="muted small">{t.fps.cpuBound}</p>}
            {gpuIndex.standIn && <p className="muted small">{t.fps.standIn(gpuIndex.standIn)}</p>}
            <p className="muted small">{t.fps.reference({ gpu: source.gpuReference, cpu: source.cpuReference })}</p>
            <p className="muted small">{t.fps.source({ name: source.name, date: source.retrieved })}</p>
          </>
        ) : (
          <p className="muted small">{t.fps.noEstimate}</p>
        )}
      </section>
    </>
  );
}
