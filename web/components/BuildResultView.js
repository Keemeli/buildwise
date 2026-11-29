"use client";

import Link from "next/link";
import { formatEuros, resolutionLabel } from "@/lib/api";
import { useT } from "@/lib/locale";
import PartsTable from "@/components/PartsTable";
import FpsChart from "@/components/FpsChart";
import { partNames } from "@/lib/part-names";
import { encodeResultBuild } from "@/lib/build-link";
import benchmarks from "@/data/benchmarks.json";
import { DEFAULT_RAM_GB, estimateFps } from "@/lib/fps-model";
import { benchmarkSource, gpuIndexFor, optionsFor, tableForGame } from "@/lib/benchmarks";

// Texts of the budget-search result page. The data is fetched on the server
// (app/suggestion/page.js); this part only renders it in the chosen language.

export function BackLink() {
  const t = useT();
  return (
    <Link href="/" className="back">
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
export default function BuildResultView({ build, game, gameName, exclude, kept = [] }) {
  const t = useT();
  const leftover = build.budgetCents - build.totalCents;

  // FPS from the build's GPU, with the builder's benchmark model (app/builder/page.js): no
  // invented numbers. A GPU without catalogue specs (mock rows) or outside the index gets
  // no estimate. The builder's default preset, or the highest one the game has.
  const gpu = build.parts.find((p) => p.category === "gpu");
  const gpuIndex = gpu?.specs ? gpuIndexFor(gpu, benchmarks) : null;
  const gameOptions = optionsFor(benchmarks, game);
  const preset = gameOptions.presets.includes("ultra") ? "ultra" : gameOptions.presets.at(-1);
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
        {gameName} · {formatEuros(build.budgetCents, t.locale)}
      </h1>
      {kept.length > 0 && <p className="muted">{t.result.keptParts(partNames(kept, t))}</p>}
      {exclude.length > 0 && (
        <p className="muted">{t.result.ownedParts(exclude.map((c) => t.categories[c]))}</p>
      )}

      <div className="summary">
        <div className="card stat">
          <span className="stat-label">{t.result.totalPrice}</span>
          <span className="stat-value">{formatEuros(build.totalCents, t.locale)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">{t.result.leftInBudget}</span>
          <span className="stat-value">{formatEuros(leftover, t.locale)}</span>
        </div>
        <div className="card stat">
          <span className="stat-label">{t.result.fpsAt(resolutionLabel(headline?.res ?? "1080p"))}</span>
          <span className="stat-value">{headline?.avg ?? "—"}</span>
        </div>
      </div>

      <section className="card">
        <div className="card-header">
          <h2>{t.result.components}</h2>
          <Link href={`/builder?b=${encodeResultBuild({ parts: build.parts, exclude, game })}`} className="button button-secondary small-button">
            {t.result.editInBuilder}
          </Link>
        </div>
        <p className="muted small">{t.result.editInBuilderHint}</p>
        <PartsTable parts={build.parts} />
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
            <p className="muted small">{t.fps.reference({ gpu: source.gpuReference, cpu: source.cpuReference })}</p>
            <p className="muted small">{t.fps.source({ name: source.name, date: source.retrieved })}</p>
          </>
        ) : (
          <p className="muted small">{t.fps.noEstimate}</p>
        )}
        <ul className="notes">
          {build.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
