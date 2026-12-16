"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import styles from "./GamePicker.module.css";

// Rows drawn per "show more" step. The full list is ~120 games; drawing all of them
// makes every keystroke rebuild 120 nodes for no visible gain.
const PAGE_SIZE = 60;

// ---------------------------------------------------------------------------
// Pure search helpers (exported so they can be tested without a browser)
// ---------------------------------------------------------------------------

// Lowercase, strip diacritics, collapse punctuation and whitespace. "Pokémon",
// "POKEMON" and "pokemon" all become "pokemon"; "Counter-Strike" and
// "counter strike" both become "counter strike"; "Assassin's Creed" loses its
// apostrophe so a searcher who omits it still finds the game.
export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// Rank tiers, best first. Every prefix tier sits above every substring tier.
//   0  the whole name is the query
//   1  the name starts with the query
//   2  a word in the name starts with the query
//   3  the id is or starts with the query
//   4  the name contains the query
//   5  the id contains the query
//   6  the year is or starts with the query
//   7  the tokens are all present but not next to each other
const RANK = { exact: 0, namePrefix: 1, wordPrefix: 2, idPrefix: 3, nameSubstring: 4, idSubstring: 5, year: 6, tokens: 7 };

// Every token must match somewhere; the whole query is ranked when it appears
// contiguously. Returns a new array, best match first, ties by name then id.
export function rankGames(games, query) {
  const list = Array.isArray(games) ? games : [];
  const normalized = normalizeText(query);
  if (!normalized) return list.slice();

  const tokens = normalized.split(" ").filter(Boolean);
  const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
  const scored = [];

  for (const game of list) {
    if (!game) continue;
    const name = normalizeText(game.name);
    const id = normalizeText(game.id);
    const year = normalizeText(game.year);
    const haystack = `${name} ${id} ${year}`;
    if (!tokens.every((token) => haystack.includes(token))) continue;

    let rank = RANK.tokens;
    if (name === normalized) rank = RANK.exact;
    else if (name.startsWith(normalized)) rank = RANK.namePrefix;
    else if (name.split(" ").some((word) => word.startsWith(normalized))) rank = RANK.wordPrefix;
    else if (id === normalized || id.startsWith(normalized)) rank = RANK.idPrefix;
    else if (name.includes(normalized)) rank = RANK.nameSubstring;
    else if (id.includes(normalized)) rank = RANK.idSubstring;
    else if (year === normalized || year.startsWith(normalized)) rank = RANK.year;

    scored.push({ game, rank });
  }

  scored.sort(
    (a, b) =>
      a.rank - b.rank ||
      collator.compare(String(a.game.name ?? ""), String(b.game.name ?? "")) ||
      collator.compare(String(a.game.id ?? ""), String(b.game.id ?? "")),
  );
  return scored.map((entry) => entry.game);
}

// A game is "estimated" when its FPS numbers are proxied from another game's
// measurements. Everything else is measured directly.
export function isProxyGame(game) {
  return game?.benchmark?.kind === "proxy";
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

// games: [{ id, name, year, genre, benchmark: { kind: "measured" | "proxy", game } }]
// value: the selected game id; onChange(id) — called with the picked id.
// labels: { placeholder, noResults, measured, proxy, groupMeasured, groupProxy }
//         Optional extras: showMore (string or (n) => string), results (same).
// id: DOM id prefix (defaults to a React-generated one).
// defaultOpen is only for previews/tests: the real control starts closed.
export default function GamePicker({
  games = [],
  value,
  onChange,
  labels = {},
  id,
  disabled = false,
  defaultOpen = false,
}) {
  const reactId = useId();
  const baseId = String(id ?? `gamepicker-${reactId}`).replace(/[^a-zA-Z0-9_-]/g, "-");
  const buttonId = `${baseId}-button`;
  const inputId = `${baseId}-search`;
  const listId = `${baseId}-listbox`;

  const [open, setOpen] = useState(Boolean(defaultOpen));
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Panel position in viewport coordinates (position: fixed), measured from the
  // trigger when it opens. Null during SSR, where the stylesheet's absolute
  // fallback keeps the static markup sane.
  const [position, setPosition] = useState(null);

  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const inputRef = useRef(null);

  const list = useMemo(() => (Array.isArray(games) ? games : []), [games]);
  const selected = useMemo(() => list.find((game) => game.id === value) ?? null, [list, value]);

  const ranked = useMemo(() => rankGames(list, query), [list, query]);

  // Measured games first, then estimated ones; relevance order is kept inside
  // each group. The cap applies to the combined list so the panel stays fast.
  const view = useMemo(() => {
    const measured = [];
    const proxy = [];
    for (const game of ranked) (isProxyGame(game) ? proxy : measured).push(game);
    const ordered = [...measured, ...proxy];
    const visible = ordered.slice(0, limit);
    const measuredRows = [];
    const proxyRows = [];
    visible.forEach((game, index) => {
      (isProxyGame(game) ? proxyRows : measuredRows).push({ game, index });
    });
    return {
      total: ordered.length,
      visible,
      measured: measuredRows,
      proxy: proxyRows,
      measuredTotal: measured.length,
      proxyTotal: proxy.length,
      hasMore: ordered.length > visible.length,
    };
  }, [ranked, limit]);

  const maxIndex = view.hasMore ? view.visible.length : view.visible.length - 1;

  const optionId = (index) => `${baseId}-opt-${index}`;
  const activeOptionId =
    open && activeIndex >= 0 && activeIndex <= maxIndex && (view.visible.length > 0 || view.hasMore)
      ? optionId(activeIndex)
      : undefined;

  // Opening resets the search and starts from the first row. The reset lives in
  // the handlers (not an effect) so opening does not trigger a cascading render.
  useEffect(() => {
    if (!open) return undefined;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // Close when the pointer lands outside the control. The panel is a child of
  // the root even when it is fixed-positioned, so this keeps working.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // Anchor the panel to the trigger and keep it inside the viewport. On narrow
  // screens it spans the screen minus an 8 px gutter; on desktop it is 22rem
  // wide at most and slides left/right to fit. It opens upwards when there is
  // no room below.
  function measurePosition() {
    const trigger = buttonRef.current;
    if (!trigger || typeof window === "undefined") return null;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gutter = 8;
    const width = vw <= 480 ? Math.max(0, vw - gutter * 2) : Math.min(352, vw - gutter * 2);
    const left = Math.max(gutter, Math.min(rect.left, vw - width - gutter));
    const spaceBelow = vh - rect.bottom - gutter;
    const spaceAbove = rect.top - gutter;
    const openUp = spaceBelow < 260 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(180, Math.min(416, openUp ? spaceAbove : spaceBelow));
    return openUp
      ? { left, width, maxHeight, top: "auto", bottom: Math.round(vh - rect.top + 6) }
      : { left, width, maxHeight, top: Math.round(rect.bottom + 6), bottom: "auto" };
  }

  useEffect(() => {
    if (!open) return undefined;
    const update = () => setPosition(measurePosition());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  // Keep the active row visible.
  function moveTo(next) {
    if (maxIndex < 0) return;
    const clamped = Math.max(0, Math.min(next, maxIndex));
    setActiveIndex(clamped);
    if (typeof document !== "undefined") {
      requestAnimationFrame(() => {
        document.getElementById(optionId(clamped))?.scrollIntoView({ block: "nearest" });
      });
    }
  }

  function closeAndFocus() {
    setOpen(false);
    setPosition(null);
    // The button is always mounted, so focusing it now cannot race the close.
    buttonRef.current?.focus();
  }

  function selectGame(game) {
    if (!game) return;
    onChange?.(game.id);
    closeAndFocus();
  }

  function showMore() {
    setLimit((current) => current + PAGE_SIZE);
    setActiveIndex(Math.min(view.visible.length, Math.max(0, maxIndex)));
  }

  function activate(index) {
    if (index < 0) return;
    if (index < view.visible.length) selectGame(view.visible[index]);
    else if (view.hasMore) showMore();
  }

  function openPanel() {
    setQuery("");
    setActiveIndex(0);
    setLimit(PAGE_SIZE);
    // Measured before the panel exists, so it opens at the right place in the
    // same commit instead of appearing at a stale position for one frame.
    setPosition(measurePosition());
    setOpen(true);
  }

  function onTriggerKeyDown(event) {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openPanel();
    }
  }

  function onInputKeyDown(event) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveTo(activeIndex + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveTo(activeIndex - 1);
        break;
      case "Home":
        event.preventDefault();
        moveTo(0);
        break;
      case "End":
        event.preventDefault();
        moveTo(maxIndex);
        break;
      case "Enter":
        event.preventDefault();
        activate(activeIndex);
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        closeAndFocus();
        break;
      case "Tab":
        // Let the browser move focus first, then close if it left the control.
        window.setTimeout(() => {
          if (!rootRef.current?.contains(document.activeElement)) setOpen(false);
        }, 0);
        break;
      default:
        break;
    }
  }

  function onQueryChange(event) {
    setQuery(event.target.value);
    setActiveIndex(0);
    setLimit(PAGE_SIZE);
  }

  const groupMeasuredLabel = labels.groupMeasured ?? labels.measured ?? "Measured";
  const groupProxyLabel = labels.groupProxy ?? "Estimated";
  const proxyBadge = labels.proxy ?? "estimate";
  const placeholder = labels.placeholder ?? "Choose a game";
  const noResults = labels.noResults ?? "No games found";

  const countText =
    typeof labels.results === "function"
      ? labels.results(view.total)
      : labels.results
        ? `${labels.results} ${view.total}`
        : String(view.total);

  const hiddenCount = Math.max(0, view.total - view.visible.length);
  const showMoreText =
    typeof labels.showMore === "function"
      ? labels.showMore(hiddenCount)
      : labels.showMore
        ? `${labels.showMore} (${hiddenCount})`
        : `Show more (${hiddenCount})`;

  const panelStyle = position
    ? {
        position: "fixed",
        left: `${position.left}px`,
        width: `${position.width}px`,
        top: position.top === "auto" ? "auto" : `${position.top}px`,
        bottom: position.bottom === "auto" ? "auto" : `${position.bottom}px`,
        maxHeight: `${position.maxHeight}px`,
      }
    : undefined;

  const renderOption = (game, index) => {
    const active = index === activeIndex;
    return (
      <div
        key={game.id ?? index}
        id={optionId(index)}
        role="option"
        aria-selected={active}
        className={`${styles.option}${active ? ` ${styles.optionActive}` : ""}`}
        onMouseDown={(event) => event.preventDefault()}
        onMouseEnter={() => setActiveIndex(index)}
        onClick={() => selectGame(game)}
      >
        <span className={styles.optionName}>{game.name}</span>
        {isProxyGame(game) && <span className={styles.badge}>{proxyBadge}</span>}
        {game.year ? <span className={styles.year}>{game.year}</span> : null}
      </div>
    );
  };

  return (
    <div className={styles.wrap} ref={rootRef}>
      <button
        type="button"
        id={buttonId}
        ref={buttonRef}
        className={styles.trigger}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title={selected ? selected.name : placeholder}
        onClick={() => (open ? setOpen(false) : openPanel())}
        onKeyDown={onTriggerKeyDown}
      >
        <span className={styles.triggerLabel}>{selected ? selected.name : placeholder}</span>
        <span className={styles.chevron} aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div className={styles.panel} style={panelStyle}>
          <input
            ref={inputRef}
            id={inputId}
            className={styles.search}
            type="text"
            role="combobox"
            autoComplete="off"
            spellCheck={false}
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            aria-label={placeholder}
            placeholder={placeholder}
            value={query}
            onChange={onQueryChange}
            onKeyDown={onInputKeyDown}
          />

          <div className={styles.listbox} id={listId} role="listbox" aria-labelledby={inputId} tabIndex={-1}>
            {view.measured.length > 0 && (
              <div role="group" aria-labelledby={`${baseId}-group-measured`} className={styles.group}>
                <div className={styles.groupHeader} id={`${baseId}-group-measured`}>
                  <span>{groupMeasuredLabel}</span>
                  <span className={styles.groupCount}>{view.measuredTotal}</span>
                </div>
                {view.measured.map(({ game, index }) => renderOption(game, index))}
              </div>
            )}

            {view.proxy.length > 0 && (
              <div role="group" aria-labelledby={`${baseId}-group-proxy`} className={styles.group}>
                <div className={styles.groupHeader} id={`${baseId}-group-proxy`}>
                  <span>{groupProxyLabel}</span>
                  <span className={styles.groupCount}>{view.proxyTotal}</span>
                </div>
                {view.proxy.map(({ game, index }) => renderOption(game, index))}
              </div>
            )}

            {view.hasMore && (
              <div
                id={optionId(view.visible.length)}
                role="option"
                aria-selected={activeIndex === view.visible.length}
                className={`${styles.option} ${styles.showMore}${
                  activeIndex === view.visible.length ? ` ${styles.optionActive}` : ""
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(view.visible.length)}
                onClick={showMore}
              >
                {showMoreText}
              </div>
            )}

            {view.total === 0 && <div className={styles.empty}>{noResults}</div>}
          </div>

          <div className={styles.srOnly} role="status" aria-live="polite">
            {countText}
          </div>
        </div>
      )}
    </div>
  );
}
