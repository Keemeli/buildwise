"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GAMES } from "@/mock/build";
import { useT } from "@/lib/locale";
import { formatEuros } from "@/lib/api";
import { cheapestOffer } from "@/lib/catalog-shared";
import { partNames } from "@/lib/part-names";

const MIN = 500;
const MAX = 4000;

// Only the builder passes `owned` and `kept` (the front page has neither), and there the
// note about how the budget is spent is always shown.
// `owned`: categories the user already has. Left out of the build and the budget.
// `kept`: parts the user has chosen to buy (e.g. the graphics card they want). The search
//   builds around them, and their price comes out of the budget.
// `ownedParts`: owned parts whose model the user has chosen. Shown in the result at 0 €.
// `minimums`: { [game]: cents } — each game's minimum budget (lib/recommend.js
//   minimumBudgets). Only the front page passes it: in the builder, the chosen and owned parts
//   change the minimum, and the result page offers the cheapest build with them instead.
export default function BudgetForm({ owned, kept = [], ownedParts = [], minimums }) {
  const t = useT();
  const router = useRouter();
  const [budget, setBudget] = useState(1200);
  const [game, setGame] = useState(GAMES[0].id);

  const keptCents = kept.reduce((sum, part) => sum + cheapestOffer(part).priceCents, 0);
  // Whole euros, rounded up, so the minimum build always fits.
  const minimumEur = minimums?.[game] ? Math.ceil(minimums[game] / 100) : null;
  const gameName = GAMES.find((g) => g.id === game)?.name ?? game;

  function handleSubmit(event) {
    event.preventDefault();
    const params = new URLSearchParams({ budget: String(budget), game });
    if (owned?.length > 0) params.set("exclude", owned.join(","));
    if (kept.length > 0) params.set("keep", kept.map((part) => part.id).join(","));
    if (ownedParts.length > 0) params.set("own", ownedParts.map((part) => part.id).join(","));
    router.push(`/suggestion?${params}`);
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <label>
        {t.budget.budget}
        <div className="budget-row">
          <input
            type="range"
            min={MIN}
            max={MAX}
            step="50"
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            style={{ "--fill": `${((budget - MIN) / (MAX - MIN)) * 100}%` }}
          />
          <input
            type="number"
            min="300"
            max="10000"
            // Any whole euro: a step of 50 made the browser reject a minimum budget like 711 €
            step="1"
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            className="budget-number"
          />
          <span>€</span>
        </div>
      </label>

      <label>
        {t.budget.game}
        <select value={game} onChange={(e) => setGame(e.target.value)}>
          {GAMES.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>

      {minimumEur !== null && (
        <div className="budget-minimum">
          <p className={budget < minimumEur ? "budget-over" : "muted small"}>
            {budget < minimumEur
              ? t.budget.belowMinimum({ game: gameName, amount: formatEuros(minimumEur * 100, t.locale) })
              : t.budget.minimum({ game: gameName, amount: formatEuros(minimumEur * 100, t.locale) })}
          </p>
          {budget < minimumEur && (
            <button type="button" className="button button-secondary small-button" onClick={() => setBudget(minimumEur)}>
              {t.budget.useMinimum(formatEuros(minimumEur * 100, t.locale))}
            </button>
          )}
        </div>
      )}

      {owned && (
        <div className="budget-owned-note">
          {kept.length > 0 && (
            <p>
              {t.builder.budgetKeptNote(partNames(kept.map((part) => part.category), t))}
            </p>
          )}
          <p>{t.builder.budgetOwnedNote(owned.map((c) => t.categories[c]))}</p>
          {keptCents > budget * 100 && (
            <p className="budget-over">{t.builder.budgetKeptOver(formatEuros(keptCents, t.locale))}</p>
          )}
        </div>
      )}

      <button type="submit" className="button">
        {t.budget.submit}
      </button>
    </form>
  );
}
