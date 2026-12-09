// Category names for a list of parts, with repeats counted: ["gpu", "storage", "storage"]
// → ["Näytönohjain", "Tallennustila ×2"]. Keeps the order in which each category first appears.
export function partNames(categories, t) {
  const counts = new Map();
  for (const c of categories) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts].map(([c, n]) => `${t.categories[c] ?? c}${n > 1 ? ` ×${n}` : ""}`);
}
