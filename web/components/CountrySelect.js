"use client";

import { REGION_CODES, regionOf } from "@/lib/regions";
import styles from "./CountrySelect.module.css";

// Country picker for the parts catalogue: a native <select>, so the browser supplies the
// keyboard model the header's RegionSwitch gets from custom handlers — Up/Down move the
// selection, Home/End jump to the ends, first-letter type-ahead works, and the value is
// announced on change. Nothing is re-implemented here that could drift from that.
//
// Every visible and spoken string comes from props; this file never imports strings.ts:
//
//   labels = { fi: "Suomi", id: "Indonesia", sg: "Singapore", kr: "Korea", jp: "Japan" }
//   label       optional visible label ("Maa"), tied to the control with htmlFor
//   ariaLabel   required when `label` is omitted ("Maa")
//
// A code without a label falls back to its uppercase code, which is a locale tag rather
// than copy (same rule as RegionSwitch). Props: value, onChange(code), labels, codes
// (optional subset/order), id, label, ariaLabel, disabled, className, name.
export default function CountrySelect({
  value,
  onChange,
  labels = {},
  codes = REGION_CODES,
  id = "country-select",
  label,
  ariaLabel,
  disabled = false,
  className,
  name,
}) {
  // An unknown or missing `value` shows the default market as selected instead of an
  // empty control; the raw prop is kept for the change test below.
  const current = regionOf(value).code;
  const names = labels ?? {};
  const labelId = `${id}-label`;

  function select(code) {
    // Compare with the raw prop, not the resolved default: a parent holding a stale code
    // still has to hear about the correction when the default market is chosen.
    if (code !== value) onChange?.(code);
  }

  return (
    <div className={className ? `${styles.wrap} ${className}` : styles.wrap}>
      {label ? (
        <label id={labelId} className={styles.label} htmlFor={id}>
          {label}
        </label>
      ) : null}
      <select
        id={id}
        name={name ?? id}
        className={styles.select}
        value={current}
        disabled={disabled}
        aria-labelledby={label ? labelId : undefined}
        aria-label={label ? undefined : ariaLabel}
        onChange={(event) => select(event.target.value)}
      >
        {codes.map((code) => {
          const text = names[code] ?? code.toUpperCase();
          return (
            <option key={code} value={code} lang={regionOf(code)?.locale}>
              {text}
            </option>
          );
        })}
      </select>
    </div>
  );
}
