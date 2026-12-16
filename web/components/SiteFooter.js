"use client";

import { useSyncExternalStore } from "react";
import { useT } from "@/lib/locale";
import { regionShops } from "@/lib/regions";

// The market lives in the URL (`?market=id`), and the footer must agree with the page: a
// Jakarta page that says "Prices from Datatronic · Jimms · Proshop" is simply untrue.
// Read through useSyncExternalStore rather than an effect so the server render (no URL)
// stays null and the browser render reads the real query without a second render pass.
const subscribe = () => () => {};
const readMarket = () => new URLSearchParams(window.location.search).get("market");
const serverMarket = () => null;

// `updatedIso`: catalogue date as YYYY-MM-DD; formatted in the chosen language.
// `shops`: the default market's shop line, used when the URL names no market.
export default function SiteFooter({ shops, updatedIso }) {
  const t = useT();
  const market = useSyncExternalStore(subscribe, readMarket, serverMarket);
  const line = market ? regionShops(market) : shops;
  const updated = new Date(updatedIso).toLocaleDateString(t.locale, { timeZone: "UTC" });
  return <footer className="site-footer">{t.footer(line, updated)}</footer>;
}
