// The game catalogue must stay honest: every entry either has its own measured fps table or
// names the measured game it borrows from. Run with `npm run check:games`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const games = JSON.parse(readFileSync(new URL("../data/games.json", import.meta.url)));
const benchmarks = JSON.parse(readFileSync(new URL("../data/benchmarks.json", import.meta.url)));
const measured = Object.keys(benchmarks.games);
const GENRES = new Set(["fps", "esports", "battle-royale", "moba", "mmo", "rpg", "racing",
  "strategy", "simulation", "sports", "horror", "survival", "sandbox", "indie"]);

const fail = [];
const ok = (cond, msg) => { if (!cond) fail.push(msg); };

ok(games.length >= 120, `catalogue has ${games.length} games, expected at least 120`);
ok(new Set(games.map((g) => g.id)).size === games.length, "ids are not unique");
for (const g of games) {
  ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(g.id), `bad id: ${g.id}`);
  ok(typeof g.name === "string" && g.name.length > 1, `missing name for ${g.id}`);
  ok(Number.isInteger(g.year) && g.year >= 1990 && g.year <= 2026, `bad year for ${g.id}: ${g.year}`);
  ok(GENRES.has(g.genre), `unknown genre for ${g.id}: ${g.genre}`);
  ok(measured.includes(g.benchmark.game), `${g.id} points at unmeasured game ${g.benchmark.game}`);
  ok(g.benchmark.kind === "measured" ? g.benchmark.game === g.id : true,
    `${g.id} is marked measured but borrows ${g.benchmark.game}`);
}
// Alphabetical by display name, case-insensitive.
const sorted = [...games].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
ok(sorted.every((g, i) => g.id === games[i].id), "catalogue is not alphabetical by name");
// Every measured game must appear as a titled entry, or the picker cannot offer it.
for (const id of measured) ok(games.some((g) => g.id === id), `measured game ${id} missing from catalogue`);
ok(games.filter((g) => g.benchmark.kind === "measured").length === measured.length,
  "measured count does not match benchmarks.json");

if (fail.length) {
  console.error(`✗ ${fail.length} problem(s):\n` + fail.map((f) => `  - ${f}`).join("\n"));
  process.exit(1);
}
const proxied = games.length - measured.length;
console.log(`✓ ${games.length} games: ${measured.length} measured, ${proxied} proxied | ` +
  `${new Set(games.map((g) => g.genre)).size} genres | alphabetical`);
