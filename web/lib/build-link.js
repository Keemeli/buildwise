// Share links for the builder: the whole build in one URL, /builder?b=<code>.
//
// The code holds part ids, not whole parts, so a shared build always shows today's prices.
// Format (version 1), as JSON, then base64url:
//   { v: 1, game, storageRows, parts: { [slotKey]: { id, category } }, owned: { [slotKey]: true } }
// slotKey is the builder's own key: "cpu", ..., "storage", "storage:2" ... "storage:4".
// Each part carries its category because parts are fetched one category at a time.

import { SLOTS } from "@/lib/catalog-shared";
import { loadCategory } from "@/lib/useCategory";

const VERSION = 1;
const MAX_STORAGE = 4;

// Slot keys a link may contain, and the category each one holds.
const SLOT_CATEGORY = new Map([
  ...SLOTS.map((s) => [s.category, s.category]),
  ...Array.from({ length: MAX_STORAGE - 1 }, (_, i) => [`storage:${i + 2}`, "storage"]),
]);

// Text <-> URL-safe base64. Ids are ASCII today, but go through UTF-8 so nothing breaks if not.
function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(code) {
  const base64 = code.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

// The builder's state -> link code.
// selected: { [slotKey]: component }, owned: { [slotKey]: boolean }
export function encodeBuild({ selected, owned, storageRows, game }) {
  const parts = {};
  for (const [key, part] of Object.entries(selected)) {
    if (part && SLOT_CATEGORY.has(key)) parts[key] = { id: part.id, category: part.category };
  }
  const ownedKeys = Object.fromEntries(
    Object.entries(owned).filter(([key, isOwned]) => isOwned && SLOT_CATEGORY.has(key)).map(([key]) => [key, true]),
  );
  return toBase64Url(JSON.stringify({ v: VERSION, game, storageRows, parts, owned: ownedKeys }));
}

// A budget-search result (rows of PartsTable) -> link code, so the builder opens with it.
// Rows need a catalogue `id` to come along; rows without one (mock data) are left out.
// `exclude`: owned categories, so slots owned without a known model stay marked owned.
export function encodeResultBuild({ parts, exclude = [], game }) {
  const selected = {};
  const owned = {};
  let drives = 0;
  const nextDriveKey = () => (drives === MAX_STORAGE ? null : `storage${++drives === 1 ? "" : `:${drives}`}`);

  for (const part of parts) {
    if (!part.id || !SLOT_CATEGORY.has(part.category)) continue;
    const key = part.category === "storage" ? nextDriveKey() : part.category;
    if (!key || selected[key]) continue; // one part per slot, four drives at most
    selected[key] = part;
    if (part.owned) owned[key] = true;
  }
  // Owned without a known model: the slot stays empty but marked as the user's own.
  for (const category of exclude) {
    if (!SLOT_CATEGORY.has(category) || parts.some((p) => p.owned && p.category === category)) continue;
    const key = category === "storage" ? nextDriveKey() : category;
    if (key && !selected[key]) owned[key] = true;
  }
  return encodeBuild({ selected, owned, storageRows: Math.max(drives, 1), game });
}

// Link code -> checked build data, or null if the code is broken or from an unknown version.
// Unknown slot keys and parts in the wrong slot are dropped.
export function decodeBuild(code) {
  let data;
  try {
    data = JSON.parse(fromBase64Url(code));
  } catch {
    return null;
  }
  if (!data || data.v !== VERSION || typeof data.parts !== "object" || data.parts === null) return null;

  const parts = {};
  for (const [key, part] of Object.entries(data.parts)) {
    if (SLOT_CATEGORY.get(key) === part?.category && typeof part.id === "string") parts[key] = part;
  }
  const owned = {};
  for (const [key, isOwned] of Object.entries(data.owned ?? {})) {
    if (isOwned === true && SLOT_CATEGORY.has(key)) owned[key] = true;
  }
  const rows = Number(data.storageRows);
  return {
    parts,
    owned,
    storageRows: Number.isInteger(rows) ? Math.min(Math.max(rows, 1), MAX_STORAGE) : 1,
    game: typeof data.game === "string" ? data.game : null,
  };
}

// Decoded build -> the builder's state, with the parts fetched from the catalogue.
// `missing`: how many parts are no longer sold; their slots stay empty.
export async function restoreBuild(decoded) {
  const categories = [...new Set(Object.values(decoded.parts).map((p) => p.category))];
  const lists = new Map(await Promise.all(categories.map(async (c) => [c, await loadCategory(c)])));

  const selected = {};
  let missing = 0;
  for (const [key, { id, category }] of Object.entries(decoded.parts)) {
    const part = lists.get(category)?.find((c) => c.id === id);
    if (part) selected[key] = part;
    else missing += 1;
  }
  return { selected, owned: decoded.owned, storageRows: decoded.storageRows, game: decoded.game, missing };
}
