import Landing from "@/components/Landing";
import benchmarks from "@/data/benchmarks.json";
import { COMPONENTS, CATALOG_META, SHOPS } from "@/lib/catalog";
import { minimumBudgets } from "@/lib/recommend";
import { GAMES } from "@/mock/build";

// Front page. The catalogue is read on the server so the landing page can show real
// numbers (how many parts, which shops, when updated) without shipping the data. The same
// goes for each game's minimum budget, which the budget form shows.
export default function HomePage() {
  const minimums = minimumBudgets({ components: COMPONENTS, benchmarks, games: GAMES.map((g) => g.id) });
  return (
    <Landing
      partCount={COMPONENTS.length}
      shops={SHOPS}
      updatedIso={CATALOG_META.generatedAt}
      minimums={minimums}
    />
  );
}
