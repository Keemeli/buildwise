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
export default function BudgetForm({ owned, kept = [], ownedParts = [] }) {
  const t = useT();
  const router = useRouter();
  const [budget, setBudget] = useState(1200);
  const [game, setGame] = useState(GAMES[0].id);

  const keptCents = kept.reduce((sum, part) => sum + cheapestOffer(part).priceCents, 0);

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
            step="50"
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
