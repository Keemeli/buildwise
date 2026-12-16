// The recommendation engine: a budget and a game in, the build with the highest frame rate
// that fits out. Runs on the server (app/suggestion/page.js → lib/api.js getBuild).
//
// It reuses the builder's own rules, so a recommended build and the same build opened in
// the builder can never disagree:
//   - FPS: lib/fps-model.js + lib/benchmarks.js (the card's index × the game's "high" rows)
//   - compatibility: lib/compat.js (the final check of every build)
//   - processors: the tier list in lib/cpu-tiers.js (at least the benchmark's reference CPU,
//     an i5-13400). Coolers are ignored for now: a CPU may be picked whether or not it comes
//     with one, and no cooler is in the price (issue #44).
//
// Order of choices:
//   1. GPU: every model (its cheapest version) is estimated; under 60 fps at 1080p is out.
//   2. Per CPU, the cheapest platform: board, 2 × 8 GB memory at the platform's sweet-spot
//      speed (more if the game asks for more), the cheapest NVMe drive of 500 GB or more
//      (1 TB if it costs no more).
//   3. ATX power supply sized from the parts' draw; the case last — the cheapest one every
//      check passes for.
//   4. Winner: the highest 1440p frame rate within budget; within 5 % of it, the cheaper.
//      Processor-heavy games (CPU_FIRST_FPS) choose the other way round: the best CPU that
//      leaves money for a card reaching the game's fps target, then the fastest such card.
//   5. Leftover budget: a faster CPU, then 2 × 16 GB memory, then lower-latency
//      memory (DDR5 CL30, DDR4 CL16), then a Gold power supply, and last a bigger drive (the
//      largest of 1, 2 or 4 TB that still fits).
//      (The GPU comes first in that order, but step 4 has already spent on it what a
//      worthwhile — 5 % or more — upgrade would need.)
//
// Parts the user chose in the builder stay in the build: `keep` are bought (in the budget),
// `own` are already theirs (0 €). A category in `exclude` without a known model is left out.
//
// A build is for one market at a time (`market`, a lowercase code, default "fi"). Every
// candidate must have at least one listing in that market, and every price is that market's
// cheapest listing — never the global cheapest, which is a Finnish price once the catalogue
// carries more than one market. A kept part the market cannot buy yields an honest noBuild.
//
// Pure: everything comes in as arguments, so it can be tested on any catalogue.

import { SLOTS, chipsetKey } from "./catalog-shared";
import { benchmarkSourceFor, resolveBenchmarkGame } from "./games.js";
import { DEFAULT_MARKET, cheapestListingForMarket, listingPriceCents, listingsForMarket, normalizeMarket } from "./markets";
import { cpuTier, isX3d } from "./cpu-tiers";
import { checkCompatibility, powerBasis } from "./compat";
import { DEFAULT_RAM_GB, estimateFps } from "./fps-model";
import { gpuIndexFor, tableForGame } from "./benchmarks";

export const PRESET = "high";
export const MIN_FPS = 60;
export const RESOLUTIONS = ["1080p", "1440p", "4K"];
const FILTER_RES = "1080p";
const WINNER_RES = "1440p";
// Processor-heavy games, and the 1440p frame rate that is enough from the graphics card. Once
// a card reaches it, a better processor goes before a faster card. A game that is not listed
// (Cyberpunk 2077) puts the graphics card first. Our own judgement, not measured data: the
// benchmark source has no per-game processor figures.
const CPU_FIRST_FPS = { cs2: 200, valorant: 240, fortnite: 165, minecraft: 144 };
const CLOSE_ENOUGH = 0.05; // a GPU less than 5 % faster is not worth its extra price
const SWEET_SPOT_MHZ = { DDR4: 3200, DDR5: 6000 }; // faster memory adds nothing in games
const LOW_LATENCY_CL = { DDR4: 16, DDR5: 30 }; // what leftover budget can upgrade the memory to
const MIN_RAM_GB = 16;
const MIN_STORAGE_GB = 500;
const ONE_TB_GB = 1000;
const STORAGE_STEPS_GB = [4000, 2000, ONE_TB_GB]; // what leftover budget can upgrade the drive to
// A card without a length on its data sheet needs a case the longest card in the data fits.
const UNKNOWN_GPU_LENGTH_MM = 360;
const PSU_HEADROOM = 1.3; // same 30 % margin as compat.js warns below
const GOLD = 3;

const known = (v) => v !== null && v !== undefined && v !== "";

// "DDR5", "DDR5-SDRAM", ["DDR4", "DDR5"] -> ["DDR5"] / ["DDR4", "DDR5"]
const ddrTypes = (value) => [
  ...new Set(
    (Array.isArray(value) ? value : [value]).flatMap((v) => String(v ?? "").toUpperCase().match(/DDR\d/g) ?? []),
  ),
];

// "80 PLUS Gold" / "90%" -> 0 (none or unknown) … 5 (Titanium)
function efficiencyRank(value) {
  const text = String(value ?? "").toLowerCase();
  const named = ["bronze", "silver", "gold", "platinum", "titanium"].findIndex((n) => text.includes(n));
  if (named >= 0) return named + 1;
  const pct = Number(text.match(/(\d{2})\s*%/)?.[1]);
  if (!pct) return 0;
  return pct >= 94 ? 5 : pct >= 92 ? 4 : pct >= 90 ? 3 : pct >= 88 ? 2 : pct >= 85 ? 1 : 0;
}

// A card's estimate at every resolution, or null when the index does not cover it.
function gpuFps(gpu, game, benchmarks) {
  if (!gpu) return null;
  const index = gpuIndexFor(gpu, benchmarks);
  if (!index) return null;
  const table = tableForGame(benchmarks, game);
  const fps = {};
  for (const res of RESOLUTIONS) {
    const e = estimateFps({ table, game, resolution: res, preset: PRESET, ramGb: DEFAULT_RAM_GB, gpuIndex: index[res] ?? null });
    fps[res] = { avg: e.avg, low1: e.low1 };
  }
  return fps;
}

// Each game's minimum budget: the price of its minimum build, in cents (null when none
// reaches the fps floor). Shown on the budget form, which offers it when the budget is short.
export function minimumBudgets({ components, benchmarks, games, market = DEFAULT_MARKET }) {
  return Object.fromEntries(
    games.map((game) => {
      const build = recommendBuild({ components, benchmarks, game, minimum: true, market });
      return [game, build.status === "ok" ? build.totalCents : null];
    }),
  );
}

// "AMD Ryzen 7 9800X3D suoritin 4,7 GHz ..." -> "AMD Ryzen 7 9800X3D"
const cpuName = (cpu) => String(cpu?.name ?? "").split(/\s+suoritin\b/i)[0];
// A tray part is sold without its cooler even when the data sheet of the boxed version says
// one is included (seen on a Ryzen 5 7500F).
// Names that say the box holds no cooler: tray/OEM packs and the Finnish "without a cooler".

// Chipset tiers: how much board a chipset is, and which class of processor deserves it.
const CHIPSET_TIERS = {
  A320: 1, A520: 1, A620: 1, B450: 2, B550: 3, B650: 3, B650E: 4,
  X470: 3, X570: 4, X670: 4, X670E: 5, X870: 5, X870E: 5, TRX40: 5, WRX80: 5,
  H410: 1, H510: 1, H610: 1, H470: 2, B460: 2, H570: 3, B560: 3, H670: 3,
  B660: 3, B760: 3, B860: 3, H770: 3, Z490: 4, Z590: 4, Z690: 4, Z790: 4, Z890: 5,
  W480: 4, W580: 4, W680: 4, W790: 5,
};
function boardTier(chipset) {
  if (!chipset) return null;
  return CHIPSET_TIERS[String(chipset).toUpperCase().replace(/\s+/g, "")] ?? null;
}
function requiredBoardTier(tier) {
  if (!tier) return 1;
  if (tier >= 3) return 3;
  return tier === 2 ? 2 : 1;
}

const TRAY_NAME = /konekasau|\btray\b|\bmpk\b|\blokero\b|ilman j.{1,2}hdint|without (a )?cooler|no cooler|oem/i;
// Order of processors in a processor-heavy game: by tier, X3D first within a tier.
const cpuFirstRank = (cpu) => cpuTier(cpu) + (isX3d(cpu) ? 0.5 : 0);
const gpuName = (gpu) => gpu?.specs?.graphics_chipset || gpu?.specs?.chipset || gpu?.name || "";

/**
 * @param {object} input
 * @param {object[]} input.components  the catalogue (lib/catalog.js COMPONENTS)
 * @param {object}   input.benchmarks  data/benchmarks.json
 * @param {number}   input.budgetCents
 * @param {string}   input.game
 * @param {string[]} [input.exclude]   categories the user owns (with or without a known model)
 * @param {object[]} [input.keep]      catalogue parts to buy, kept in the build
 * @param {object[]} [input.own]       catalogue parts the user owns, at 0 €
 * @param {boolean}  [input.minimum]   the cheapest build over the fps floor instead (no budget needed)
 * @param {string}   [input.market]    market code the build is for ("fi", "id", "sg", "kr", "jp"); default "fi"
 * @returns {object} { status: "ok", picks, totalCents, fps, reasons, notes, leftoverCents }
 *                   or { status: "noBuild", cheapestCents } (cheapestCents null: none at all)
 */
export function recommendBuild({ components, benchmarks, budgetCents = Infinity, game, exclude = [], keep = [], own = [], minimum = false, market = DEFAULT_MARKET }) {
  const marketCode = normalizeMarket(market);
  // The cheapest listing in *this* market. Cached per call (and per market, because the
  // function starts fresh for each call): another market can never reuse these prices.
  const priceCache = new Map();
  const price = (c) => {
    if (!c) return Infinity;
    if (priceCache.has(c)) return priceCache.get(c);
    const cents = listingPriceCents(cheapestListingForMarket(c, marketCode)) ?? Infinity;
    priceCache.set(c, cents);
    return cents;
  };
  const byPrice = (a, b) => price(a) - price(b);
  const cheapestOf = (list) => list.reduce((best, c) => (best && price(best) <= price(c) ? best : c), null);

  const pinned = {}; // category -> [{ component, role }]
  for (const c of keep) (pinned[c.category] ??= []).push({ component: c, role: "kept" });
  for (const c of own) (pinned[c.category] ??= []).push({ component: c, role: "owned" });
  // Owned without a model: nothing to buy and nothing to check for that slot.
  const skipped = new Set(exclude.filter((c) => !pinned[c]));
  const pin = (category) => pinned[category]?.[0]?.component ?? null;

  // A part the user asked to buy must exist in this market; otherwise the build would quote
  // a price the market does not have. An owned part is already theirs at 0, so it needs no
  // listing here. (Untagged listings count as the default market, see lib/markets.js.)
  if (keep.some((c) => !listingsForMarket(c, marketCode).length)) {
    return { status: "noBuild", cheapestCents: null };
  }

  // Every candidate list is restricted to parts this market can actually buy.
  const inCategory = (category) =>
    components.filter((c) => c.category === category && listingsForMarket(c, marketCode).length > 0);
  // The fps tables exist for five measured games. Any other game resolves to the measured
  // game whose load profile matches it, and the result says so rather than presenting a
  // proxy number as if it had been measured for this title.
  const benchmarkGame = resolveBenchmarkGame(game);
  const gameNeedGb = Number(benchmarks?.games?.[benchmarkGame]?.ramNeedGb) || 0;
  const ramGb = Math.max(MIN_RAM_GB, gameNeedGb);

  // ---- 1. Graphics cards by model, 60 fps or more at 1080p. Each model keeps its versions
  // cheapest first: the cheapest one often has no power figure, so the PSU cannot be sized
  // for it, and the next version is tried instead of dropping the whole model.
  let gpuModels; // [{ versions: [gpu], fps }]
  if (pin("gpu") || skipped.has("gpu")) {
    gpuModels = [{ versions: [pin("gpu")], fps: gpuFps(pin("gpu"), benchmarkGame, benchmarks) }];
  } else {
    const models = new Map();
    for (const gpu of inCategory("gpu")) {
      const key = chipsetKey(gpu.specs.chipset || gpu.specs.graphics_chipset);
      // Same rule for cards: no published power figure means no sized power supply.
      if (!key || (!known(gpu.specs.recommended_psu_w) && !known(gpu.specs.power_draw_w))) continue;
      const model = `${key}|${gpu.specs.vram_gb ?? ""}`;
      if (!models.has(model)) models.set(model, []);
      models.get(model).push(gpu);
    }
    gpuModels = [...models.values()]
      .map((versions) => ({ versions: versions.sort(byPrice), fps: gpuFps(versions[0], benchmarkGame, benchmarks) }))
      .filter((m) => m.fps?.[FILTER_RES]?.avg >= MIN_FPS && m.fps?.[WINNER_RES]?.avg)
      // The full catalogue holds hundreds of near-identical models. A model whose cheapest
      // version cannot fit the budget can never win, so the pool is bounded by the budget.
      .sort((a, b) => price(a.versions[0]) - price(b.versions[0]))
      .filter((m) => price(m.versions[0]) <= budgetCents)
      .slice(0, 80);
  }

  // ---- 2. Processors and their cheapest platform
  let cpus;
  if (pin("cpu") || skipped.has("cpu")) {
    cpus = [pin("cpu")];
  } else {
    const models = new Map();
    for (const cpu of inCategory("cpu")) {
      // Without a TDP the power supply cannot be sized, so the part cannot enter a build at
      // all. With the full catalogue most processors lack one; they must not crowd out the
      // ones that can actually be assembled.
      if (cpuTier(cpu) === 0 || !known(cpu.specs.socket) || !known(cpu.specs.tdp_w)) continue;
      const model = cpu.model || cpu.name;
      if (!models.has(model) || price(cpu) < price(models.get(model))) models.set(model, cpu);
    }
    cpus = [...models.values()].sort(byPrice);
  }

  const boards = inCategory("motherboard").filter(
    (b) => known(b.specs.socket) && ddrTypes(b.specs.memory_type).length > 0 && known(b.specs.form_factor),
  );
  // A CPU with no board for its socket can never assemble, and the full catalogue has far more
  // processors than it has platforms. Filtering by socket and keeping the cheapest 120 turns a
  // ~300 × 1 000 search into a few thousand candidate pairs without changing the winner.
  const boardSockets = new Set(boards.map((b) => b.specs.socket));
  cpus = cpus.filter((c) => c === null || !c.specs?.socket || boardSockets.has(c.specs.socket)).slice(0, 40);
  const memories = inCategory("memory").filter((m) => m.specs.modules?.count && m.specs.modules?.size_gb);
  const drives = inCategory("storage").filter(
    (s) => (s.specs.kind === "nvme" || s.specs.nvme === true) && s.specs.capacity_gb >= MIN_STORAGE_GB,
  );
  const psus = inCategory("psu").filter((p) => p.specs.form_factor === "ATX" && known(p.specs.wattage_w)).sort(byPrice);
  // Air coolers the engine can place: a socket list and a published height are both needed,
  // because those are the two numbers the compatibility rules check.
  const coolers = inCategory("cooler")
    .filter((c) => Array.isArray(c.specs.sockets) && c.specs.sockets.length && known(c.specs.height_mm))
    .sort(byPrice);
  // The case only has to publish a graphics-card clearance. Supported board sizes are not in
  // the shops' data sheets, so a missing list must not disqualify the case: the compatibility
  // check reports the board fit as unchecked, which is the honest answer.
  const cases = inCategory("case")
    .filter((c) => known(c.specs.max_gpu_length_mm) && c.specs.psu_included !== true)
    .sort(byPrice);

  // Two modules of `totalGb`, at the sweet-spot speed (or the fastest below it).
  function memoryFor(board, totalGb) {
    const types = ddrTypes(board.specs.memory_type);
    const kits = memories.filter(
      (m) =>
        m.specs.modules.count === 2 &&
        m.specs.modules.size_gb === totalGb / 2 &&
        ddrTypes(m.specs.memory_type).some((t) => types.includes(t)),
    );
    for (const type of types) {
      const sweet = SWEET_SPOT_MHZ[type];
      if (!sweet) continue;
      const ofType = kits.filter((m) => ddrTypes(m.specs.memory_type).includes(type) && known(m.specs.speed_mhz));
      const exact = cheapestOf(ofType.filter((m) => m.specs.speed_mhz === sweet));
      if (exact) return exact;
      const slower = ofType.filter((m) => m.specs.speed_mhz < sweet);
      if (slower.length) {
        const fastest = Math.max(...slower.map((m) => m.specs.speed_mhz));
        return cheapestOf(slower.filter((m) => m.specs.speed_mhz === fastest));
      }
    }
    return null;
  }

  // The cheapest kit like `kit` (type, speed, modules) with low latency; null when `kit`
  // already has it or no such kit is sold.
  function lowLatencyKit(kit) {
    const [type] = ddrTypes(kit.specs.memory_type);
    const isLow = (m) => known(m.specs.cas_latency) && m.specs.cas_latency <= LOW_LATENCY_CL[type];
    if (isLow(kit)) return null;
    return cheapestOf(
      memories.filter(
        (m) =>
          isLow(m) &&
          ddrTypes(m.specs.memory_type).includes(type) &&
          m.specs.speed_mhz === kit.specs.speed_mhz &&
          m.specs.modules.count === kit.specs.modules.count &&
          m.specs.modules.size_gb === kit.specs.modules.size_gb,
      ),
    );
  }

  function driveFor() {
    const smallest = cheapestOf(drives);
    const terabyte = cheapestOf(drives.filter((d) => d.specs.capacity_gb >= ONE_TB_GB));
    return terabyte && smallest && price(terabyte) <= price(smallest) ? terabyte : smallest;
  }

  // The cheapest M.2 drive of at least `minGb` (2.5" and U.2 NVMe drives are server parts).
  const biggerDrive = (minGb) =>
    cheapestOf(drives.filter((d) => d.specs.capacity_gb >= minGb && /^M.2/i.test(d.specs.form_factor ?? "")));

  const platforms = new Map();
  function platformFor(cpu, totalGb = ramGb) {
    // Components have no id; the socket and the board tier decide the platform, so those are
    // the cache key. The market is part of it: a platform cached for one market's prices and
    // availability must never answer for another.
    const want = requiredBoardTier(cpu ? cpuTier(cpu) : 0);
    const key = `${marketCode}|${cpu?.specs?.socket ?? "none"}|${want}|${totalGb}`;
    if (platforms.has(key)) return platforms.get(key);
    let platform = null;
    // A board for an owned CPU of unknown model cannot be matched to its socket, so that
    // case has no platform unless the board is chosen too.
    // A processor of a given class deserves a board of that class: the cheapest socket match is
    // how an A520 ended up under a Ryzen 7 5800X3D. When nothing reaches the tier, the cheapest
    // same-socket board is still offered rather than refusing to build at all.
    const sameSocket = cpu ? boards.filter((b) => b.specs.socket === cpu.specs.socket) : [];
    const tiered = sameSocket.filter((b) => (boardTier(b.specs.chipset) ?? 0) >= want);
    const cheapestSame = cheapestOf(sameSocket);
    const board =
      pin("motherboard") ??
      (skipped.has("motherboard") || !cpu ? null : (cheapestOf(tiered) ?? cheapestSame));
    if (board || skipped.has("motherboard")) {
      const memory = pin("memory") ?? (skipped.has("memory") || !board ? null : memoryFor(board, totalGb));
      const storage = pinned.storage ? pinned.storage.map((p) => p.component) : skipped.has("storage") ? [] : [driveFor()];
      if ((memory || skipped.has("memory")) && storage.every(Boolean))
        platform = { board, memory, storage, upgraded: board !== cheapestSame };
    }
    platforms.set(key, platform);
    return platform;
  }

  // The PSU's minimum wattage for these parts, or null when nothing says how much they draw.
  function psuNeedW(cpu, gpu) {
    const { watts, basis } = powerBasis({ cpu, gpu });
    if (watts === null) return null;
    return basis === "parts" ? Math.ceil((watts * PSU_HEADROOM) / 50) * 50 : watts;
  }
  // Both lookups are pure functions of a couple of numbers, and the search calls them tens of
  // thousands of times on the full catalogue: memoise them or the page never finishes.
  const psuCache = new Map();
  function psuFor(need, minRank = 0) {
    const key = `${marketCode}|${need}|${minRank}`;
    if (psuCache.has(key)) return psuCache.get(key);
    const found = psus.find((p) => p.specs.wattage_w >= need && efficiencyRank(p.specs.efficiency) >= minRank) ?? null;
    psuCache.set(key, found);
    return found;
  }

  const caseCache = new Map();
  function caseFor(board, gpu) {
    const length = gpu ? (gpu.specs.length_mm ?? UNKNOWN_GPU_LENGTH_MM) : UNKNOWN_GPU_LENGTH_MM;
    const formFactor = board?.specs?.form_factor ?? "";
    const key = `${marketCode}|${formFactor}|${length}`;
    if (caseCache.has(key)) return caseCache.get(key);
    const found =
      cases.find(
        (c) =>
          (!board || !known(c.specs.form_factors) || c.specs.form_factors.includes(board.specs.form_factor)) &&
          c.specs.max_gpu_length_mm >= length,
      ) ?? null;
    caseCache.set(key, found);
    return found;
  }

  // One complete build, or null when a slot cannot be filled or a check fails.
  // `kit` and `drive` replace the platform's own memory and drive (leftover-budget upgrades).
  const assembleCache = new Map();
  function assemble(args) {
    if (args.kit || args.drive) return assembleUncached(args);
    // Components carry no id, so the offer URL is what identifies a part here. Keying on a
    // missing field made every pair share one cache entry and one failure poisoned the search.
    // The URL must be this market's cheapest listing, and the market is in the key too.
    const ident = (c) => (c ? cheapestListingForMarket(c, marketCode)?.url ?? c.name : "");
    const key = `${marketCode}|${ident(args.cpu)}|${ident(args.gpu)}|${args.totalGb ?? ramGb}|${args.psuRank ?? 0}`;
    if (assembleCache.has(key)) return assembleCache.get(key);
    const result = assembleUncached(args);
    assembleCache.set(key, result);
    return result;
  }
  function assembleUncached({ cpu, gpu, fps, totalGb = ramGb, psuRank = 0, kit = null, drive = null }) {
    const platform = platformFor(cpu, totalGb);
    if (!platform) return null;
    const storage = drive ? [drive] : platform.storage;
    let psu = pin("psu");
    if (!psu && !skipped.has("psu")) {
      const need = psuNeedW(cpu, gpu);
      psu = need === null ? null : psuFor(need, psuRank);
      if (!psu) return null;
    }
    const pcCase = pin("case") ?? (skipped.has("case") ? null : caseFor(platform.board, gpu));
    if (!pcCase && !skipped.has("case")) return null;

    // A tray CPU ships without a cooler, so the build buys the cheapest one that mounts and
    // fits the case. An owned or pinned cooler wins; an included stock cooler needs nothing.
    let cooler = pin("cooler");
    if (!cooler && !skipped.has("cooler") && needsCooler(cpu)) {
      const max = pcCase?.specs?.max_cooler_height_mm;
      cooler =
        coolers.find(
          (c) => c.specs.sockets.includes(cpu?.specs?.socket) && (!known(max) || c.specs.height_mm <= max),
        ) ?? null;
    }

    const slots = {
      cpu,
      cooler,
      motherboard: platform.board,
      memory: kit ?? platform.memory,
      gpu,
      storage: storage[0] ?? null,
      psu,
      case: pcCase,
    };
    const issues = checkCompatibility(slots, { ownedUnknown: [...skipped] });
    if (issues.some((i) => i.level === "error")) return null;

    const roleOf = (component) =>
      Object.values(pinned).flat().find((p) => p.component === component)?.role ?? "bought";
    const picks = [];
    for (const { category } of SLOTS) {
      const parts = category === "storage" ? storage : [slots[category]];
      for (const component of parts) if (component) picks.push({ component, role: roleOf(component) });
    }
    const totalCents = picks.reduce((sum, p) => sum + (p.role === "owned" ? 0 : price(p.component)), 0);
    return {
      picks,
      slots,
      totalCents,
      fps,
      cpu,
      gpu,
      totalGb,
      psuRank,
      board: slots.motherboard ?? null,
      boardUpgraded: platform.upgraded === true,
    };
  }

  // ---- 3. Every GPU model: its cheapest version and CPU platform that make a working build
  const builds = [];
  for (const { versions, fps } of gpuModels) {
    let build = null;
    // CPUs are sorted by price and do not change the estimate, so the first that works wins.
    for (const gpu of versions) {
      for (const cpu of cpus) if ((build = assemble({ cpu, gpu, fps }))) break;
      if (build) break;
    }
    if (build) builds.push(build);
  }
  // One GPU model with the cheapest of the given CPUs' platforms, or null.
  function cheapestWith({ versions, fps }, cpuList) {
    for (const gpu of versions) {
      const working = cpuList.map((cpu) => assemble({ cpu, gpu, fps })).filter(Boolean);
      if (working.length) return cheapestBuild(working);
    }
    return null;
  }
  // A tray CPU ships without a cooler; a data sheet that does not say is unknown. Both mean
  // the build must add one, which is what assemble does when a compatible cooler exists.
  function needsCooler(cpu) {
    if (!cpu) return false;
    if (TRAY_NAME.test(cpu.name ?? "")) return true;
    return cpu.specs.cooler_included === false;
  }
  // The note survives only when no compatible cooler could be placed in the build.
  function baseNotes({ cpu, slots }) {
    if (!cpu || own.includes(cpu)) return [];
    if (slots?.cooler) return [];
    const included = TRAY_NAME.test(cpu.name ?? "") ? false : cpu.specs.cooler_included;
    if (included === true) return [];
    return [{ code: included === false ? "noCooler" : "coolerUnknown", params: { cpu: cpuName(cpu) } }];
  }

  // 0 when there is no estimate (an owned card of unknown model, or one outside the index)
  const fpsOf = (b) => b.fps?.[WINNER_RES]?.avg ?? 0;
  const cheapestBuild = (list) => list.reduce((best, b) => (best && best.totalCents <= b.totalCents ? best : b), null);
  const affordable = builds.filter((b) => b.totalCents <= budgetCents);
  if (affordable.length === 0) {
    return { status: "noBuild", cheapestCents: cheapestBuild(builds)?.totalCents ?? null };
  }

  // The minimum build: the cheapest one over the fps floor, nothing spent on top of it.
  if (minimum) {
    const cheapest = cheapestBuild(affordable);
    return { status: "ok", minimum: true, picks: cheapest.picks, totalCents: cheapest.totalCents, fps: cheapest.fps, reasons: [], notes: baseNotes(cheapest), benchmarkSource: benchmarkSourceFor(game) };
  }

  // ---- 4. Processor-heavy game: only builds with the best CPU that still leaves money for a
  // card reaching the fps target. When no build reaches it, the graphics card goes first.
  let pool = builds;
  const targetFps = CPU_FIRST_FPS[benchmarkGame];
  let cpuFirst = false;
  if (targetFps && !pin("cpu") && !skipped.has("cpu")) {
    const goodCards = gpuModels.filter((m) => m.fps?.[WINNER_RES]?.avg >= targetFps).slice(0, 20);
    const ranks = [...new Set(cpus.map(cpuFirstRank))].sort((a, b) => b - a);
    for (const rank of ranks) {
      const ranked = cpus.filter((c) => cpuFirstRank(c) === rank).slice(0, 12);
      const candidates = goodCards.map((m) => cheapestWith(m, ranked)).filter(Boolean);
      if (candidates.some((b) => b.totalCents <= budgetCents)) {
        pool = candidates;
        cpuFirst = rank > ranks.at(-1); // the lowest rank is no choice for the CPU
        break;
      }
    }
  }

  // The winner: fastest within budget, or the cheaper one when within 5 %
  const inBudget = pool.filter((b) => b.totalCents <= budgetCents);
  const bestFps = Math.max(...inBudget.map(fpsOf));
  const close = inBudget.filter((b) => fpsOf(b) >= bestFps * (1 - CLOSE_ENOUGH));
  let winner = close.reduce((best, b) => (best && best.totalCents <= b.totalCents ? best : b));
  const fastest = inBudget.find((b) => fpsOf(b) === bestFps);

  const reasons = [];
  if (cpuFirst && !pin("gpu")) {
    reasons.push({ code: "cpuFirst", params: { game: benchmarks?.games?.[benchmarkGame]?.name ?? benchmarkGame, cpu: cpuName(winner.cpu), card: gpuName(winner.gpu), fps: fpsOf(winner), target: targetFps } });
  }
  const pct = (a, b) => Math.round((fpsOf(a) / fpsOf(b) - 1) * 100);
  if (fastest !== winner && fpsOf(winner) > 0) {
    reasons.push({ code: "closeButCheaper", params: { card: gpuName(fastest.gpu), pct: pct(fastest, winner), moreCents: fastest.totalCents - winner.totalCents } });
  }
  if (winner.board && winner.boardUpgraded) {
    reasons.push({ code: "boardForCpu", params: { board: `${winner.board.brand} ${winner.board.model}`.trim() } });
  }
  // The cheapest build that would have been a real step up (5 % or more), over budget.
  const stepUp = pool
    .filter((b) => b.totalCents > budgetCents && fpsOf(winner) > 0 && fpsOf(b) >= fpsOf(winner) * (1 + CLOSE_ENOUGH))
    .reduce((best, b) => (best && best.totalCents <= b.totalCents ? best : b), null);
  if (stepUp) {
    reasons.push({ code: cpuFirst ? "fasterOverBudgetSameCpu" : "fasterOverBudget", params: { card: gpuName(stepUp.gpu), pct: pct(stepUp, winner), overCents: stepUp.totalCents - budgetCents } });
  } else if (!pin("gpu") && fpsOf(winner) > 0) {
    reasons.push({ code: "fastestAvailable", params: { card: gpuName(winner.gpu) } });
  }

  // ---- 5. Leftover budget: a faster CPU, then more memory, then lower-latency memory,
  // then a Gold power supply, then a bigger drive
  const upgrades = [];
  const fits = (b) => b && b.totalCents <= budgetCents;
  if (!pin("cpu")) {
    const faster = cpus
      .filter((c) => cpuTier(c) > cpuTier(winner.cpu))
      .map((cpu) => assemble({ cpu, gpu: winner.gpu, fps: winner.fps, totalGb: winner.totalGb }))
      .filter(fits)
      .sort((a, b) => cpuTier(b.cpu) - cpuTier(a.cpu) || a.totalCents - b.totalCents)[0];
    if (faster) {
      winner = faster;
      upgrades.push("cpu");
    }
  }
  if (!pin("memory") && !skipped.has("memory") && winner.totalGb < 32) {
    const more = assemble({ cpu: winner.cpu, gpu: winner.gpu, fps: winner.fps, totalGb: 32 });
    if (fits(more)) {
      winner = more;
      upgrades.push("memory");
    }
  }
  if (!pin("memory") && winner.slots.memory) {
    const { cpu, gpu, fps, totalGb, psuRank } = winner;
    const kit = lowLatencyKit(winner.slots.memory);
    const quicker = kit && assemble({ cpu, gpu, fps, totalGb, psuRank, kit });
    if (fits(quicker)) {
      winner = quicker;
      upgrades.push("latency");
    }
  }
  if (!pin("psu") && !skipped.has("psu") && efficiencyRank(winner.slots.psu?.specs.efficiency) < GOLD) {
    const gold = assemble({ cpu: winner.cpu, gpu: winner.gpu, fps: winner.fps, totalGb: winner.totalGb, psuRank: GOLD, kit: winner.slots.memory });
    if (fits(gold)) {
      winner = gold;
      upgrades.push("psu");
    }
  }
  if (!pin("storage") && !skipped.has("storage")) {
    const { cpu, gpu, fps, totalGb, psuRank } = winner;
    const currentGb = winner.slots.storage.specs.capacity_gb;
    for (const minGb of STORAGE_STEPS_GB) {
      if (minGb <= currentGb) break;
      const drive = biggerDrive(minGb);
      const bigger = drive && assemble({ cpu, gpu, fps, totalGb, psuRank, kit: winner.slots.memory, drive });
      if (fits(bigger)) {
        winner = bigger;
        upgrades.push("storage");
        break;
      }
    }
  }

  const notes = baseNotes(winner);
  if (upgrades.length) notes.push({ code: "upgrades", params: { upgrades } });
  const leftoverCents = budgetCents - winner.totalCents;
  if (leftoverCents >= budgetCents * CLOSE_ENOUGH) notes.push({ code: "leftover", params: { leftoverCents } });

  return { status: "ok", picks: winner.picks, totalCents: winner.totalCents, fps: winner.fps, reasons, notes, leftoverCents, benchmarkSource: benchmarkSourceFor(game) };
}
