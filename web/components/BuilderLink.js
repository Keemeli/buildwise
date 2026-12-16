"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/locale";
import { isValidRegion, normalizeRegionCode } from "@/lib/regions";

// The builder is entered from pages priced in a market (`?market=id`), so the header link
// must carry it: a Jakarta result page that opens the builder in Finland would quote euros
// for the same parts. Read through useSyncExternalStore, like SiteFooter, so the server
// render stays market-less and the browser render reads the query without a Suspense
// boundary (which would stall the whole page).
const subscribe = () => () => {};
const readMarket = () => {
  const value = new URLSearchParams(window.location.search).get("market");
  return isValidRegion(value) ? normalizeRegionCode(value) : null;
};
const serverMarket = () => null;

export default function BuilderLink() {
  const t = useT();
  // The header lives in the layout, which persists across client-side navigation.
  // usePathname re-renders it on every route change so the market is re-read (the store
  // itself has no events to subscribe to); without it, navigating within the app kept the
  // href from the previous page.
  usePathname();
  const market = useSyncExternalStore(subscribe, readMarket, serverMarket);
  return (
    <Link href={market ? `/builder?market=${market}` : "/builder"} className="nav-link">
      {t.nav.builder}
    </Link>
  );
}
