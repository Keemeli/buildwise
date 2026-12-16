import games from "../data/games.json";

// The catalogue is the user-facing truth: what a shopper can pick. Only five of these have
// measured fps tables; the rest resolve to the measured game whose load profile matches, and
// every result says which one that was.
export const GAMES = games;
export const GAME_BY_ID = new Map(games.map((g) => [g.id, g]));
export const MEASURED_GAMES = games.filter((g) => g.benchmark.kind === "measured").map((g) => g.id);
export const FALLBACK_GAME = "cs2";

// An id that is not in the catalogue at all still has to produce a build: fall back to the
// reference game and let the caller mark the result as proxied.
export function resolveBenchmarkGame(id) {
  const game = GAME_BY_ID.get(id);
  if (!game) return FALLBACK_GAME;
  return game.benchmark.game;
}

// What the result page should say about where the numbers came from.
export function benchmarkSourceFor(id) {
  const game = GAME_BY_ID.get(id);
  const measured = game ? game.benchmark.game : FALLBACK_GAME;
  return { game: measured, proxied: !game || game.benchmark.kind !== "measured" };
}
