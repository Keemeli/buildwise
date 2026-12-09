"use client";

import { createContext, useContext } from "react";

// The catalogue's date for client components (the builder runs in the browser and cannot
// read lib/catalog.js). The root layout passes the same value the footer shows.
const CatalogDate = createContext(null);

export function CatalogMetaProvider({ updatedIso, children }) {
  return <CatalogDate.Provider value={updatedIso}>{children}</CatalogDate.Provider>;
}

// The date the prices were fetched, formatted in the chosen language; null if unknown.
export function useCatalogDate(locale) {
  const iso = useContext(CatalogDate);
  return iso ? new Date(iso).toLocaleDateString(locale, { timeZone: "UTC" }) : null;
}
