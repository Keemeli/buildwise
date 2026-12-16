"use client";

import { useRef } from "react";
import { REGIONS, REGION_CODES, regionOf } from "@/lib/regions";
import styles from "./RegionSwitch.module.css";

// Market switcher, styled like the header's language switch.
//
// Every visible and spoken string comes from `labels`, so this file never imports
// strings.ts and the parent can wire translations later without touching it:
//
//   labels = {
//     label: "Alue",                              // optional visible group label
//     ariaLabel: "Alue",                          // required if `label` is omitted
//     regions: { fi: "Suomi", id: "Indonesia" },  // name of each market (used as button text)
//     short: { fi: "FI", id: "ID" },              // optional compact button text
//   }
//
// A missing label for a code falls back to the uppercase code (a locale tag, not copy).
// Props: region (current code), onChange(code), labels, codes (optional subset/order), id.
export default function RegionSwitch({
  region,
  onChange,
  labels = {},
  codes = REGION_CODES,
  id = "region-switch",
}) {
  const buttons = useRef([]);
  // An unknown `region` shows the default market as pressed instead of nothing.
  const current = regionOf(region).code;
  const labelId = `${id}-label`;
  const names = labels.regions ?? {};

  function select(code) {
    // Compare with the raw prop, not the resolved default: if the parent holds an unknown
    // code, clicking the default market must still tell it about the correction.
    if (code !== region) onChange?.(code);
  }

  // Arrow keys move through the options and select as they go; Tab and Enter/Space are
  // native button behaviour, so the control is usable without a pointer either way.
  function handleKeyDown(event, index) {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + codes.length) % codes.length;
    buttons.current[next]?.focus();
    select(codes[next]);
  }

  return (
    <div className={styles.wrap}>
      {labels.label ? (
        <span id={labelId} className={styles.label}>
          {labels.label}
        </span>
      ) : null}
      <div
        className={styles.group}
        role="group"
        aria-labelledby={labels.label ? labelId : undefined}
        aria-label={labels.label ? undefined : labels.ariaLabel}
      >
        {codes.map((code, index) => {
          const name = names[code] ?? code.toUpperCase();
          const text = labels.short?.[code] ?? name;
          // Keep the visible text inside the accessible name (WCAG "label in name").
          const accessible = text === name ? undefined : `${name} (${text})`;
          const active = code === current;
          return (
            <button
              key={code}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              lang={REGIONS[code]?.locale}
              className={active ? `${styles.button} ${styles.on}` : styles.button}
              aria-pressed={active}
              aria-label={accessible}
              title={name}
              onClick={() => select(code)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              {text}
            </button>
          );
        })}
      </div>
    </div>
  );
}
