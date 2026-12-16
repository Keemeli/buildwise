"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GAMES } from "@/mock/build";
import { useT } from "@/lib/locale";
import { formatMoney } from "@/lib/api";
import { cheapestListingForMarket, currencyForMarket } from "@/lib/markets";
import { regionOf } from "@/lib/regions";
import { fromMinorUnits, toMinorUnits } from "@/lib/currency";
import { partNames } from "@/lib/part-names";

// Budget scales per currency. A slider that runs 500–4 000 is meaningless in rupiah
// (a single graphics card costs millions) and one that runs in millions is meaningless in
// euros, so the currency picked by the market decides the range, the step and the default.
// The currency itself comes from the region table (lib/regions.js) — this table only says
// what a sensible budget looks like in that currency.
const BUDGET_SCALE = {
  EUR: { min: 500, max: 4000, step: 50, fallback: 1200, numberMin: 300, numberMax: 10000 },
  SGD: { min: 500, max: 4000, step: 100, fallback: 1200, numberMin: 300, numberMax: 10000 },
  IDR: { min: 5_000_000, max: 40_000_000, step: 100_000, fallback: 20_000_000, numberMin: 2_000_000, numberMax: 100_000_000 },
  KRW: { min: 500_000, max: 4_000_000, step: 10_000, fallback: 1_200_000, numberMin: 300_000, numberMax: 10_000_000 },
  JPY: { min: 50_000, max: 400_000, step: 1_000, fallback: 120_000, numberMin: 30_000, numberMax: 1_000_000 },
};

const DEFAULT_SCALE = BUDGET_SCALE.EUR;

function scaleFor(currency) {
  return BUDGET_SCALE[currency] ?? DEFAULT_SCALE;
}

// The currency sign as the market writes it (€, Rp, S$, ₩, ¥), taken from Intl rather
// than a hard-coded map, so the symbol and the number share one locale.
function currencySymbol(currency, locale) {
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
    }).formatToParts(0);
    return parts.find((part) => part.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

// Only the builder passes `owned` and `kept` (the front page has neither), and there the
// note about how the budget is spent is always shown.
// `owned`: categories the user already has. Left out of the build and the budget.
// `kept`: parts the user has chosen to buy (e.g. the graphics card they want). The search
//   builds around them, and their price comes out of the budget.
// `ownedParts`: owned parts whose model the user has chosen. Shown in the result at 0 €.
// `minimums`: { [game]: cents } — each game's minimum budget (lib/recommend.js
//   minimumBudgets). Only the front page passes it: in the builder, the chosen and owned parts
//   change the minimum, and the result page offers the cheapest build with them instead.
// `market`: the country the budget is for. The amount is in that market's currency, and it
//   travels in the submitted URL so the result is priced for the same country.
export default function BudgetForm({ owned, kept = [], ownedParts = [], minimums, market = "fi" }) {
  const t = useT();
  const router = useRouter();
  const currency = currencyForMarket(market);
  const scale = scaleFor(currency);
  const region = regionOf(market);
  const regionCode = region.code;
  const marketLocale = region.locale;
  const [budget, setBudget] = useState(scale.fallback);
  const [game, setGame] = useState(GAMES[0].id);

  const budgetMinor = toMinorUnits(budget, currency) ?? 0;

  const keptCents = kept.reduce(
    (sum, part) => sum + (cheapestListingForMarket(part, regionCode)?.priceCents ?? 0),
    0,
  );
  // The minimum is stored in minor units; compare it with this budget in the same units.
  const minimumCents = minimums?.[game] ?? null;
  const gameName = GAMES.find((g) => g.id === game)?.name ?? game;

  function handleSubmit(event) {
    event.preventDefault();
    const amount = Number.isFinite(budget) && budget > 0 ? budget : scale.fallback;
    const params = new URLSearchParams({ budget: String(amount), game, market: regionCode });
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
            min={scale.min}
            max={scale.max}
            step={scale.step}
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            style={{ "--fill": `${((budget - scale.min) / (scale.max - scale.min)) * 100}%` }}
          />
          <input
            type="number"
            aria-label={t.budget.budget}
            min={scale.numberMin}
            max={scale.numberMax}
            // Any whole unit: a step of 50 made the browser reject a minimum budget like 711 €
            step="1"
            value={budget}
            onChange={(e) => setBudget(Number(e.target.value))}
            className="budget-number"
          />
          <span>{currencySymbol(currency, marketLocale)}</span>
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

      {minimumCents !== null && (
        <div className="budget-minimum">
          <p className={budgetMinor < minimumCents ? "budget-over" : "muted small"}>
            {budgetMinor < minimumCents
              ? t.budget.belowMinimum({ game: gameName, amount: formatMoney(minimumCents, regionCode, t.locale) })
              : t.budget.minimum({ game: gameName, amount: formatMoney(minimumCents, regionCode, t.locale) })}
          </p>
          {budgetMinor < minimumCents && (
            <button
              type="button"
              className="button button-secondary small-button"
              onClick={() => setBudget(Math.ceil(fromMinorUnits(minimumCents, currency)))}
            >
              {t.budget.useMinimum(formatMoney(minimumCents, regionCode, t.locale))}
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
          {keptCents > budgetMinor && (
            <p className="budget-over">{t.builder.budgetKeptOver(formatMoney(keptCents, regionCode, t.locale))}</p>
          )}
        </div>
      )}

      <button type="submit" className="button">
        {t.budget.submit}
      </button>
    </form>
  );
}
