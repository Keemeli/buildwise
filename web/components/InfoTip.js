"use client";

import { useId, useState } from "react";

// A small "i" button with an explanation. Shown on hover and keyboard focus; a tap toggles
// it on touch screens. The text is always in the page, so screen readers read it as the
// button's description.
// The click is stopped so the button can sit inside a <summary> or next to a checkbox
// without opening the section or ticking the box.
export default function InfoTip({ text, label }) {
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <span className={`info-tip${open ? " open" : ""}`} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="info-tip-button"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onBlur={() => setOpen(false)}
      >
        i
      </button>
      <span role="tooltip" id={id} className="info-tip-text">
        {text}
      </span>
    </span>
  );
}
