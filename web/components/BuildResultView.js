"use client";

import Link from "next/link";
import { formatEuros, resolutionLabel } from "@/lib/api";
import { useT } from "@/lib/locale";
import PartsTable from "@/components/PartsTable";
import FpsChart from "@/components/FpsChart";
import { partNames } from "@/lib/part-names";
import { encodeResultBuild } from "@/lib/build-link";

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
  // The headline FPS figure is the first row (1080p); the chart below shows every resolution.
  const fps = build.fps[0];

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
          <span className="stat-label">{t.result.fpsAt(resolutionLabel(fps.resolution))}</span>
          <span className="stat-value">
            {fps.min}–{fps.max}
          </span>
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
        <FpsChart fps={build.fps} />
        <ul className="notes">
          {build.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </section>
    </>
  );
}
