import Landing from "@/components/Landing";
import benchmarks from "@/data/benchmarks.json";
import { COMPONENTS, CATALOG_META, marketPartCount } from "@/lib/catalog";
import { DEFAULT_REGION, regionShops } from "@/lib/regions";
import { minimumBudgets } from "@/lib/recommend";
import { GAMES } from "@/mock/build";

// Front page. The catalogue is read on the server so the landing page can show real
// numbers (how many parts, which shops, when updated) without shipping the data. The same
// goes for each game's minimum budget, which the budget form shows.
//
// The page is Finnish: both the count and the shop line must be the Finnish slice of the
// catalogue. Counting every market made "11 178 parts" and "Datatronic · ELS.ID · Jimms"
// sit above a claim about Finnish prices.
export default function HomePage() {
  const minimums = minimumBudgets({ components: COMPONENTS, benchmarks, games: GAMES.map((g) => g.id) });
  return (
    <Landing
      partCount={marketPartCount(DEFAULT_REGION)}
      shops={regionShops(DEFAULT_REGION)}
      updatedIso={CATALOG_META.generatedAt}
      minimums={minimums}
    />
  );
}
