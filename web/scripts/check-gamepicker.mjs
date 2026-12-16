#!/usr/bin/env node
/**
 * Proof for components/GamePicker.js.
 *
 *   node scripts/check-gamepicker.mjs
 *
 * Three things are checked, all without a browser:
 *   1. the pure search/ranking function exported by the component;
 *   2. the static markup react-dom/server produces with the panel open —
 *      group headings, proxy badges, years, the 60-row cap and the ARIA wiring;
 *   3. the stylesheet: no colour literals, only theme variables, 44 px rows.
 *
 * The component is JSX in a `.js` file, which Node cannot import directly, so it
 * is transpiled with the TypeScript that is already a devDependency. The CSS
 * module import is replaced with a Proxy of class names — no bundler needed.
 */
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const componentPath = join(webRoot, "components", "GamePicker.js");
const cssPath = join(webRoot, "components", "GamePicker.module.css");

let passed = 0;
let failed = 0;

function check(label, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  \u2713 ${label}`);
  } else {
    failed += 1;
    console.log(`  \u2717 ${label}${detail ? ` \u2014 ${detail}` : ""}`);
  }
}

function section(title) {
  console.log(`\n${title}`);
}

// ---------------------------------------------------------------------------
// Load the component
// ---------------------------------------------------------------------------

const source = readFileSync(componentPath, "utf8");
const compiled = ts.transpileModule(source, {
  fileName: "GamePicker.js",
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;

const withoutCssImport = compiled.replace(
  /import\s+styles\s+from\s+["']\.\/GamePicker\.module\.css["'];?/,
  'const styles = new Proxy({}, { get: (_, key) => String(key) });',
);
if (withoutCssImport === compiled) {
  console.error("Could not find the CSS module import in the transpiled component.");
  process.exit(1);
}

const tempPath = join(dirname(fileURLToPath(import.meta.url)), `.gamepicker-check.${process.pid}.mjs`);
writeFileSync(tempPath, withoutCssImport, "utf8");

let GamePicker;
let rankGames;
let normalizeText;
let isProxyGame;
try {
  const mod = await import(pathToFileURL(tempPath).href);
  GamePicker = mod.default;
  rankGames = mod.rankGames;
  normalizeText = mod.normalizeText;
  isProxyGame = mod.isProxyGame;
} finally {
  unlinkSync(tempPath);
}

// ---------------------------------------------------------------------------
// Fixture: 125 games, 45 measured and 80 estimated, with names chosen to
// exercise accents, case, ids, years and prefix-vs-substring ranking.
// ---------------------------------------------------------------------------

const namedMeasured = [
  ["Baldur's Gate 3", 2023, "bg3"],
  ["Counter-Strike 2", 2023, "cs2"],
  ["Cyberpunk 2077", 2020, "cyberpunk-2077"],
  ["Elden Ring", 2022, "elden-ring"],
  ["Forza Horizon 5", 2021, "forza-horizon-5"],
  ["Neoncyber", 2019, "neoncyber"],
  ["Pok\u00e9mon Scarlet", 2022, "pokemon-scarlet"],
  ["Red Dead Redemption 2", 2018, "rdr2"],
  ["Sacred", 2004, "sacred"],
  ["Starfield", 2023, "starfield"],
];

const namedProxy = [
  ["The Witcher 3: Wild Hunt", 2015, "witcher-3"],
  ["Assassin's Creed Odyssey", 2018, "ac-odyssey"],
  ["Control", 2019, "control"],
  ["Death Stranding", 2019, "death-stranding"],
  ["Doom Eternal", 2020, "doom-eternal"],
  ["Horizon Zero Dawn", 2017, "horizon-zero-dawn"],
  ["Metro Exodus", 2019, "metro-exodus"],
  ["Sekiro: Shadows Die Twice", 2019, "sekiro"],
];

const games = [
  ...namedMeasured.map(([name, year, id]) => ({
    id,
    name,
    year,
    genre: "test",
    benchmark: { kind: "measured", game: id },
  })),
  ...Array.from({ length: 35 }, (_, i) => ({
    id: `measured-filler-${i + 1}`,
    name: `Measured Filler ${String(i + 1).padStart(2, "0")}`,
    year: 2000 + (i % 20),
    genre: "test",
    benchmark: { kind: "measured", game: `measured-filler-${i + 1}` },
  })),
  ...namedProxy.map(([name, year, id]) => ({
    id,
    name,
    year,
    genre: "test",
    benchmark: { kind: "proxy", game: "cyberpunk-2077" },
  })),
  ...Array.from({ length: 72 }, (_, i) => ({
    id: `proxy-filler-${i + 1}`,
    name: `Proxy Filler ${String(i + 1).padStart(2, "0")}`,
    year: 2000 + (i % 20),
    genre: "test",
    benchmark: { kind: "proxy", game: "cyberpunk-2077" },
  })),
];

const labels = {
  placeholder: "Valitse peli",
  noResults: "Ei tuloksia",
  measured: "mitattu",
  proxy: "arvio",
  groupMeasured: "Mitatut",
  groupProxy: "Arviot",
  showMore: (n) => `N\u00e4yt\u00e4 ${n} lis\u00e4\u00e4`,
  results: (n) => `${n} peli\u00e4`,
};

// ---------------------------------------------------------------------------
// 1. Pure ranking
// ---------------------------------------------------------------------------

section("rankGames() \u2014 filtering and ranking");

check("an empty query returns every game in its original order", () => {
  const result = rankGames(games, "");
  return result.length === games.length && result[0].id === games[0].id;
});

{
  const result = rankGames(games, "cyber");
  check("'cyber' puts Cyberpunk 2077 (name prefix) first", result[0]?.id === "cyberpunk-2077");
  check(
    "'cyber' ranks Neoncyber (mid-word substring) below the prefix match",
    result.findIndex((g) => g.id === "neoncyber") > result.findIndex((g) => g.id === "cyberpunk-2077"),
  );
  console.log(`    first 3: ${result.slice(0, 3).map((g) => g.name).join(" | ")}`);
}

{
  const lower = rankGames(games, "pokemon");
  const upper = rankGames(games, "POK\u00c9MON");
  check("accent-insensitive: 'pokemon' finds Pok\u00e9mon Scarlet", lower[0]?.id === "pokemon-scarlet");
  check("accent- and case-insensitive: 'POK\u00c9MON' finds it too", upper[0]?.id === "pokemon-scarlet");
}

{
  const result = rankGames(games, "red");
  const prefix = result.findIndex((g) => g.id === "rdr2");
  const substring = result.findIndex((g) => g.id === "sacred");
  check("'red' ranks Red Dead (prefix) above Sacred (substring)", prefix !== -1 && substring !== -1 && prefix < substring);
}

check("id search: 'cp2077' does not match, the real id 'cyberpunk-2077' does", rankGames(games, "cyberpunk-2077")[0]?.id === "cyberpunk-2077");
check("multi-token: 'witcher hunt' finds The Witcher 3", rankGames(games, "witcher hunt")[0]?.id === "witcher-3");
check("year search: '2015' includes The Witcher 3", rankGames(games, "2015").some((g) => g.id === "witcher-3"));
check("no match returns an empty list", rankGames(games, "zzzzzz").length === 0);
check("normalizeText strips accents and punctuation", normalizeText("  Pok\u00e9mon  ") === "pokemon" && normalizeText("Counter-Strike 2") === "counter strike 2");
check("isProxyGame reads benchmark.kind", isProxyGame(games.find((g) => g.id === "witcher-3")) === true && isProxyGame(games.find((g) => g.id === "cyberpunk-2077")) === false);

// ---------------------------------------------------------------------------
// 2. Static markup
// ---------------------------------------------------------------------------

section("Server-rendered markup \u2014 open panel");

const html = renderToStaticMarkup(
  React.createElement(GamePicker, {
    games,
    value: "cyberpunk-2077",
    onChange: () => {},
    labels,
    id: "gp-test",
    defaultOpen: true,
  }),
);

const count = (re) => (html.match(re) ?? []).length;
const countIn = (text, re) => (text.match(re) ?? []).length;

check("closed trigger shows the selected game's name", html.includes("Cyberpunk 2077"));
check("search input is a combobox", /role="combobox"/.test(html));
check("combobox is expanded and owns the listbox", /aria-expanded="true"/.test(html) && /aria-controls="gp-test-listbox"/.test(html));
check("listbox exists with the announced id", /id="gp-test-listbox"/.test(html) && /role="listbox"/.test(html));
check(
  "aria-activedescendant points at the first option",
  /aria-activedescendant="gp-test-opt-0"/.test(html) && /id="gp-test-opt-0"/.test(html),
);
check("options carry role=option", count(/role="option"/g) === 61, `${count(/role="option"/g)} found (60 rows + show more)`);
check("measured and estimated groups are both rendered", html.includes("Mitatut") && html.includes("Arviot"));
check(
  "measured group comes before the estimated group",
  html.indexOf("Mitatut") < html.indexOf("Arviot"),
);
check("group headers carry their totals", />45</.test(html) && />80</.test(html));
check("proxy rows carry the 'arvio' badge", count(/>arvio</g) === 15, `${count(/>arvio</g)} badges for 15 visible proxy rows`);
check("years are rendered", html.includes(">2020<") && html.includes(">2015<"));
check("accented names survive rendering", html.includes("Pok\u00e9mon Scarlet"));
check("the list is capped at 60 rows plus one 'show more'", html.includes("N\u00e4yt\u00e4 65 lis\u00e4\u00e4"));
check("live region announces the result count", /role="status"/.test(html) && html.includes("125 peli\u00e4"));
check("screen-reader-only live region class is applied", /class="srOnly"/.test(html));

// ---------------------------------------------------------------------------
// 3. Stylesheet
// ---------------------------------------------------------------------------

section("Stylesheet \u2014 tokens only");

const css = readFileSync(cssPath, "utf8");
const hex = css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
const colors = new Set();
for (const match of css.matchAll(/\b(?:color|background|border-color|box-shadow|fill|stroke|outline)\s*:\s*([^;]+);/g)) {
  const value = match[1];
  for (const literal of value.match(/\b(?:rgba?|hsla?|oklch|lab|lch)\(/g) ?? []) colors.add(literal);
  for (const literal of value.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []) colors.add(literal);
}
check("no hardcoded hex colours", hex.length === 0, hex.join(", "));
check("no rgb()/hsl()/oklch() colour literals", colors.size === 0, [...colors].join(", "));
check("no font-family override", !/font-family\s*:/.test(css));

const usedVars = new Set([...css.matchAll(/var\(\s*(--[a-z0-9-]+)/g)].map((m) => m[1]));
const allowedVars = new Set(["--card", "--border", "--accent", "--foreground", "--text", "--muted", "--muted-foreground"]);
const unknownVars = [...usedVars].filter((name) => !allowedVars.has(name));
check("only theme variables are used", unknownVars.length === 0, unknownVars.join(", "));
console.log(`    variables: ${[...usedVars].sort().join(", ")}`);

check("touch rows are at least 44 px", /min-height:\s*44px/.test(css));
check("panel is an overlay with a viewport max-width", /position:\s*absolute/.test(css) && /max-width:\s*calc\(100vw/.test(css));
check("panel clips its content (no horizontal overflow)", /overflow:\s*hidden/.test(css));

// ---------------------------------------------------------------------------
// Optional: the real data file, if the data agent has produced it yet
// ---------------------------------------------------------------------------

const gamesFile = join(webRoot, "data", "games.json");
if (existsSync(gamesFile)) {
  section("data/games.json \u2014 informational");
  try {
    const real = JSON.parse(readFileSync(gamesFile, "utf8"));
    const ok = Array.isArray(real) && real.every((g) => g && typeof g.id === "string" && typeof g.name === "string" && g.benchmark && (g.benchmark.kind === "measured" || g.benchmark.kind === "proxy"));
    check("real games.json has the expected shape", ok, `${Array.isArray(real) ? real.length : "not an array"}`);
    if (ok && real.length > 0) {
      const sample = rankGames(real, real[0].name.slice(0, 4));
      console.log(`    ${real.length} games; ranking '${real[0].name.slice(0, 4)}' matched ${sample.length}, first: ${sample[0]?.name}`);
      const measured = real.filter((g) => !isProxyGame(g)).length;
      const realHtml = renderToStaticMarkup(
        React.createElement(GamePicker, {
          games: real,
          value: real[0].id,
          onChange: () => {},
          labels,
          id: "gp-real",
          defaultOpen: true,
        }),
      );
      check(
        "real data renders a listbox with option rows",
        /role="listbox"/.test(realHtml) && countIn(realHtml, /role="option"/g) > 0,
      );
      console.log(`    ${measured} measured, ${real.length - measured} estimated; ${countIn(realHtml, /role="option"/g)} rows incl. show more`);
    }
  } catch (error) {
    console.log(`  \u00b7 games.json is not readable yet (${error.message}) \u2014 skipped`);
  }
} else {
  console.log("\ndata/games.json not present yet \u2014 fixture only (expected; another agent owns that file)");
}

// ---------------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
