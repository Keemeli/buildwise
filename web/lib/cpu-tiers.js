// Gaming tier of a desktop processor, for the recommendation engine (lib/recommend.js).
//
// The FPS estimates assume a CPU at least as fast as the benchmark reference, an Intel Core
// i5-13400 (data/benchmarks.json → reference.cpu), and benchmarks.json has no CPU index yet.
// So the engine only picks processors on this list. Tier 1 is the reference's level; higher
// tiers are faster in games and are what leftover budget can upgrade to.
//
// This is a judgement from public gaming benchmarks, not measured data: edit it freely.
// A processor that is not listed (i3, i5-12400, Ryzen 5 5500, APUs, server parts) is never
// picked by the engine, but stays available in the builder.
//
// Patterns are matched against the shop's name in lower case. Order does not matter; the
// highest matching tier wins.

const TIERS = [
  // Tier 1 — about i5-13400 level
  [1, /\bi5-1[34]400f?\b/],
  [1, /\bryzen 5 5600x?\b/],
  [1, /\bryzen 7 5700x\b/],
  [1, /\bryzen 5 7500f\b/],
  [1, /\bcore ultra 5 225f?\b/],

  // Tier 2
  [2, /\bi5-1[34]500\b/],
  [2, /\bi5-1[34]600(k|kf)?\b/],
  [2, /\bryzen 5 [79]600x?\b/],
  [2, /\bryzen 7 5800x\b/],
  [2, /\bryzen 5 5600x3d\b/],
  [2, /\bcore ultra 5 245k?f?\b/],

  // Tier 3
  [3, /\bryzen 7 5[78]00x3d\b/],
  [3, /\bryzen 5 7[56]00x3d\b/],
  [3, /\bryzen 7 [79]700x?\b/],
  [3, /\bi7-1[234]700(k|kf|f)?\b/],
  [3, /\bcore ultra 7 265k?f?\b/],
  [3, /\bryzen 9 [79]900x?\b/],

  // Tier 4
  [4, /\bryzen 7 7[78]00x3d\b/],
  [4, /\bi9-1[34]900(k|kf|ks|f)?\b/],
  [4, /\bryzen 9 [79]950x\b/],
  [4, /\bryzen 9 7950x3d\b/],
  [4, /\bryzen 9 [79]900x3d\b/],
  [4, /\bcore ultra 9 285k?\b/],

  // Tier 5 — the fastest gaming processors
  [5, /\bryzen 7 98[05]0x3d\b/],
  [5, /\bryzen 9 9950x3d2?\b/],
];

// AMD's large-cache processors: the extra cache helps most in processor-heavy games.
export function isX3d(cpu) {
  return /\dx3d/i.test(cpu?.name ?? cpu?.raw_name ?? "");
}

// 0 = not on the list (below the reference, or unknown).
export function cpuTier(cpu) {
  const name = String(cpu?.name ?? cpu?.raw_name ?? "").toLowerCase();
  let tier = 0;
  for (const [level, pattern] of TIERS) if (level > tier && pattern.test(name)) tier = level;
  return tier;
}
