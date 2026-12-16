"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import CountrySelect from "@/components/CountrySelect";
import GamePicker from "@/components/GamePicker";
import { decodeBuild, encodeBuild, restoreBuild } from "@/lib/build-link";
import { SLOTS, cheapestOffer, chipsetKey } from "@/lib/catalog-shared";
import { isValidRegion, normalizeRegionCode } from "@/lib/regions";
import { cheapestListingForMarket, listingsForMarket } from "@/lib/markets";
import benchmarks from "@/data/benchmarks.json";
import { DEFAULT_RAM_GB, estimateFps } from "@/lib/fps-model";
import { benchmarkSource, gpuIndexFor, optionsFor, tableForGame } from "@/lib/benchmarks";
import { GAMES } from "@/mock/build";
import { checkCompatibility, checkCoverage, powerBasis, issueKey } from "@/lib/compat";
import { formatMoney } from "@/lib/api";
import PartPicker, { specSummary } from "@/components/PartPicker";
import FpsChart from "@/components/FpsChart";
import FpsTable from "@/components/FpsTable";
import BudgetForm from "@/components/BudgetForm";
import InfoTip from "@/components/InfoTip";
import PartIcon from "@/components/PartIcon";
import ProductImage from "@/components/ProductImage";
import PcPreview from "@/components/PcPreview";
import { useT } from "@/lib/locale";
import { useCatalogDate } from "@/components/CatalogMeta";

// A build can hold up to four drives. The first one is the regular "storage" slot (the
// one compatibility checks and the preview read); the others are keyed "storage:2"...
const MAX_STORAGE = 4;
const storageKey = (n) => (n === 1 ? "storage" : `storage:${n}`);

export default function BuilderPage() {
  const t = useT();
  // When the prices were fetched: a share link shows the catalogue's prices, not today's.
  const catalogDate = useCatalogDate(t.locale);
  // { cpu: component, gpu: component, "storage:2": component, ... } — the chosen parts, by slot key.
  // Whole objects, not ids: the catalogue is not in the page, only the categories the
  // pickers have fetched.
  const [selected, setSelected] = useState({});
  // How many drive rows are shown (1–4). Extra rows start empty.
  const [storageRows, setStorageRows] = useState(1);
  const [openSlot, setOpenSlot] = useState(null);
  // The market the build is priced in: which shops, which currency, which tax.
  // A build is always for exactly one country — parts are not comparable across borders.
  const [region, setRegion] = useState("fi");
  // Default to the reference esports title, not whatever sorts first: the catalogue is
  // alphabetical and starts with a heavy AAA game.
  const [game, setGame] = useState(GAMES.some((g) => g.id === "cs2") ? "cs2" : GAMES[0].id);
  const [resolution, setResolution] = useState("1080p");
  const [preset, setPreset] = useState("ultra");
  // { case: true, ... } — slots the user already owns. Not counted in the price or the budget.
  // An owned slot may still have a model chosen (e.g. their own RTX 3060), so checks can run.
  const [owned, setOwned] = useState({});
  // Opening a share link (?b=...): null | { kind: "opening" | "opened" | "broken", missing }
  const [linkState, setLinkState] = useState(null);
  // Share button: "copied" for a moment after copying; a URL when copying failed and it is shown instead.
  const [shareState, setShareState] = useState(null);
  const copiedTimer = useRef(null);

  // ?market= and a share link (?b=) are read in an effect (not during render) so the
  // server render and the first browser render are the same.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // ?market= picks the country before anything is fetched; an unknown code is ignored
    // rather than carried into the pickers, where it would only be corrected later.
    const market = params.get("market");
    const code = params.get("b");
    const decoded = code ? decodeBuild(code) : null;
    let live = true;
    // Deferred, so the state updates happen after this effect, not inside it
    Promise.resolve()
      .then(() => {
        if (!live) return undefined;
        if (isValidRegion(market)) setRegion(normalizeRegionCode(market));
        if (!code) return undefined;
        if (!decoded) throw new Error("broken link");
        setLinkState({ kind: "opening" });
        return restoreBuild(decoded);
      })
      .then((restored) => {
        if (!live || !restored) return;
        // A share link can carry parts the linked market cannot buy. Drop them now, so the
        // first render never shows a Finnish price relabelled as another country's.
        const restoredMarket = isValidRegion(market) ? normalizeRegionCode(market) : "fi";
        const available = (part) => part && listingsForMarket(part, restoredMarket).length > 0;
        setSelected(Object.fromEntries(Object.entries(restored.selected).filter(([, part]) => available(part))));
        setOwned(restored.owned);
        setStorageRows(restored.storageRows);
        if (GAMES.some((g) => g.id === restored.game)) setGame(restored.game);
        setLinkState({ kind: "opened", missing: restored.missing });
      })
      .catch(() => live && code && setLinkState({ kind: "broken" }));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  // Copies a link that opens this build. Some browsers refuse clipboard access: then the
  // link is shown in a field to copy by hand.
  async function shareBuild() {
    const url = `${window.location.origin}/builder?market=${region}&b=${encodeBuild({ selected, owned, storageRows, game })}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareState("copied");
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setShareState(null), 2000);
    } catch {
      setShareState(url);
    }
  }

  // Switching country keeps only the parts the new market can actually buy. The kept part
  // objects carry every market's listings, so the price shown afterwards is the new
  // market's own quote — never the old price relabelled. A part with no listing there is
  // dropped instead of being priced in a currency its shops never asked for.
  function changeRegion(next) {
    const code = normalizeRegionCode(next);
    if (!isValidRegion(code) || code === region) return;
    setSelected((prev) =>
      Object.fromEntries(
        Object.entries(prev).filter(
          ([key, part]) => part && (owned[key] || listingsForMarket(part, code).length > 0),
        ),
      ),
    );
    setOpenSlot(null);
    setRegion(code);
    // The country is part of the page's address, so a reload or a shared URL prices the
    // same build in the same market. replaceState keeps the switch out of the back stack.
    const url = new URL(window.location.href);
    url.searchParams.set("market", code);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  // { cpu: componentObject | null, ... }
  const build = useMemo(
    () => Object.fromEntries(SLOTS.map((s) => [s.category, selected[s.category] ?? null])),
    [selected],
  );

  // The drives after the first one: [{ key: "storage:2", part }, ...]
  const extraDrives = Array.from({ length: storageRows - 1 }, (_, i) => {
    const key = storageKey(i + 2);
    return { key, part: selected[key] ?? null };
  });

  const ownedCategories = SLOTS.map((s) => s.category).filter((c) => owned[c]);
  // Owned, but the user hasn't said which model: checks that need it cannot run.
  const ownedUnknown = ownedCategories.filter((c) => !build[c]);
  // Every chosen part by slot key, extra drives included; owned parts are not paid for.
  const paid = [
    ...SLOTS.map((s) => [s.category, build[s.category]]),
    ...extraDrives.map((d) => [d.key, d.part]),
  ].filter(([key, part]) => part && !owned[key]);
  const totalCents = paid.reduce(
    (sum, [, part]) => sum + (cheapestListingForMarket(part, region)?.priceCents ?? 0),
    0,
  );
  const filledSlots = SLOTS.filter((s) => build[s.category] || owned[s.category]).length;
  const { watts, basis: powerBasisKind } = powerBasis(build);
  const issues = checkCompatibility(build, { ownedUnknown });
  const coverage = checkCoverage(build, { owned: ownedUnknown });
  const errors = issues.filter((i) => i.level === "error");
  const errorParts = new Set(errors.flatMap((e) => e.parts));
  const gpuTooLong = errors.some((e) => e.code === "gpuLength");

  // Problems first, then things we could not check
  const LEVEL_ORDER = { error: 0, warning: 1, unknown: 2 };
  const sortedIssues = [...issues].sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
  const hasProblems = issues.some((i) => i.level !== "unknown");
  const hasUnknowns = issues.some((i) => i.level === "unknown");

  // The estimate: the chosen card's place in the benchmark index scales the game's rows for
  // the reference card, and every number carries its source (lib/fps-model.js). A card the
  // index does not cover gets no number rather than a guess — 327 of the catalogue's 538
  // GPUs resolve today, mostly because CheckFPS does not list workstation cards.
  const gpuIndex = build.gpu ? gpuIndexFor(build.gpu, benchmarks) : null;
  const gameOptions = optionsFor(benchmarks, game);
  const source = benchmarkSource(benchmarks);
  const estimateFor = (res, presetId = preset) => estimateFps({
    table: tableForGame(benchmarks, game),
    game,
    resolution: res,
    preset: presetId,
    ramGb: DEFAULT_RAM_GB,
    gpuIndex: gpuIndex?.[res] ?? null,
  });
  const estimate = gpuIndex ? estimateFor(resolution) : null;
  const fpsRows = estimate?.avg
    ? gameOptions.resolutions.map((res) => {
        const row = estimateFor(res);
        return {
          label: `${res} · ${t.fps.settings[preset] ?? preset}`,
          avg: row.avg,
          low: row.low1,
          current: res === resolution,
        };
      })
    : null;

  // The benchmark-site table: every resolution and preset the source has for this game, with
  // the frame rate and the frame time it corresponds to. Rows come from the source, not from
  // interpolation — a combination with no row is left out rather than filled in.
  const fpsMatrix = gpuIndex
    ? gameOptions.resolutions.flatMap((res) => gameOptions.presets.map((presetId) => {
        const row = estimateFor(res, presetId);
        return {
          label: `${res} · ${t.fps.settings[presetId] ?? presetId}`,
          avg: row.avg,
          low1: row.low1,
          frameMs: row.frameMs,
          lowFrameMs: row.lowFrameMs,
          current: res === resolution && presetId === preset,
        };
      })).filter((row) => row.avg !== null)
    : [];

  // Picked from the picker into the open slot. `asOwned`: a part the user already has.
  function pickPart(component, { asOwned = false } = {}) {
    const key = openSlot.key;
    setSelected((prev) => ({ ...prev, [key]: component }));
    setOwned((prev) => ({ ...prev, [key]: asOwned }));
    setOpenSlot(null);
  }

  // "I have one, but I don't know the model": owned, no part chosen.
  function markOwnedWithoutModel(key) {
    removePart(key);
    setOwned((prev) => ({ ...prev, [key]: true }));
    setOpenSlot(null);
  }

  function unmarkOwned(key) {
    setOwned((prev) => ({ ...prev, [key]: false }));
  }

  function clearAll() {
    setSelected({});
    setOwned({});
    setStorageRows(1);
  }

  function removePart(key) {
    setSelected((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  // Removes drive row n (1–4) and moves the drives after it up one row, so the first
  // drive — the one the checks read — is always filled while any drive is.
  function removeDrive(n) {
    const shift = (prev) => {
      const next = { ...prev };
      for (let i = n; i < storageRows; i += 1) {
        const later = prev[storageKey(i + 1)];
        if (later === undefined) delete next[storageKey(i)];
        else next[storageKey(i)] = later;
      }
      delete next[storageKey(storageRows)];
      return next;
    };
    if (storageRows === 1) {
      removePart("storage");
      return;
    }
    setSelected(shift);
    setOwned(shift);
    setStorageRows((rows) => rows - 1);
  }

  // One part row. `key` is the slot key ("cpu", "storage", "storage:2"); `part` defaults to
  // the build's part for the category; `label` overrides the category name ("Drive 2");
  // `onRemove` overrides plain removal (drives move up when one is removed).
  function renderSlot({ category, key, part = build[category], label, onRemove }) {
    const slot = { category, key };
    // The offer this market would buy. A part kept through a country switch is re-quoted
    // from the new market's listing, never from the old market's price.
    const offer = part ? cheapestListingForMarket(part, region) ?? (owned[key] ? cheapestOffer(part) : null) : null;
    // Compatibility errors name categories; only the first drive is checked.
    const slotErrors = key === category ? errors.filter((e) => e.parts.includes(category)) : [];
    const isOwned = Boolean(owned[key]);
    const remove = onRemove ?? (() => removePart(key));
    // "Your part" badge; clicking it turns the slot back into a part to buy.
    const ownedBadge = (
      <button
        type="button"
        className="owned-badge"
        title={t.builder.notOwned}
        aria-label={`${t.builder.ownedBadge}: ${t.builder.notOwned}`}
        onClick={() => unmarkOwned(key)}
      >
        {t.builder.ownedBadge} <span aria-hidden="true">✕</span>
      </button>
    );

    return (
      <li
        key={key}
        className={`slot${part ? " filled" : ""}${isOwned ? " owned" : ""}${slotErrors.length ? " has-error" : ""}`}
      >
        <div className="slot-label">
          <span className="slot-icon">
            {part ? <ProductImage src={part.image} alt={part.name} category={category} size={52} /> : <PartIcon category={category} />}
          </span>
          {label ?? t.categories[category]}
        </div>

        {part ? (
          <>
            <div className="slot-part">
              <a href={offer?.url} target="_blank" rel="noopener noreferrer" className="part-name">
                {part.name}
              </a>
              <div className="part-specs">{specSummary(part, t)}</div>
            </div>
            <div className="slot-price">
              {isOwned ? (
                ownedBadge
              ) : (
                <>
                  <div className="price">{offer ? formatMoney(offer.priceCents, region, t.locale) : "–"}</div>
                  <div className="muted small">{offer?.shop}</div>
                </>
              )}
            </div>
            <div className="slot-actions">
              <button className="link-button" onClick={() => setOpenSlot(slot)}>
                {t.builder.change}
              </button>
              <button className="icon-button" onClick={remove} aria-label={t.builder.remove(label ?? t.categories[category])}>
                ✕
              </button>
            </div>
          </>
        ) : isOwned ? (
          <>
            <div className="slot-part">
              <div className="part-name">{t.builder.ownedNoModel}</div>
              <div className="part-specs">{t.builder.ownedNoModelHint}</div>
            </div>
            <div className="slot-price">{ownedBadge}</div>
            <div className="slot-actions">
              <button className="link-button" onClick={() => setOpenSlot(slot)}>
                {t.builder.chooseModel}
              </button>
            </div>
          </>
        ) : (
          <div className="slot-empty">
            <button className="add-part" onClick={() => setOpenSlot(slot)}>
              {t.builder.choose(label ?? t.categories[category])}
            </button>
            {/* An empty extra drive row can be taken away again */}
            {key !== category && (
              <button className="icon-button" onClick={remove} aria-label={t.builder.remove(label)}>
                ✕
              </button>
            )}
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="builder">
      {/* Title spans both columns, so the slots and the sidebar start on the same line */}
      <div className="builder-title">
        <h1>{t.builder.title}</h1>
        <div className="builder-title-actions">
          <CountrySelect
            value={region}
            onChange={changeRegion}
            labels={t.countries}
            label={t.countries.label}
          />
          {filledSlots > 0 && (<>
            <button type="button" className="button secondary small-button" onClick={shareBuild}>
              {shareState === "copied" ? t.share.copied : t.share.button}
            </button>
            <button className="link-button" onClick={clearAll}>
              {t.builder.clearAll}
            </button>
          </>)}
        </div>
      </div>

      {/* Clipboard refused: the link to copy by hand */}
      {shareState && shareState !== "copied" && (
        <label className="share-fallback">
          {t.share.copyByHand}
          <input type="text" readOnly value={shareState} onFocus={(e) => e.target.select()} autoFocus />
        </label>
      )}

      {linkState && (
        <div className="builder-link-notes">
          {linkState.kind === "opening" && <p className="issue neutral">{t.share.opening}</p>}
          {linkState.kind === "broken" && <p className="issue error">{t.share.broken}</p>}
          {linkState.kind === "opened" && <p className="issue neutral">{t.share.opened(catalogDate)}</p>}
          {linkState.kind === "opened" && linkState.missing > 0 && (
            <p className="issue warning">{t.share.missing(linkState.missing)}</p>
          )}
        </div>
      )}

      {/* ---------- Main: part slots ---------- */}
      <section className="builder-main">
        <ul className="slots">
          {SLOTS.flatMap((s) => {
            if (s.category !== "storage") return [renderSlot({ category: s.category, key: s.category })];
            const drives = [
              renderSlot({ category: "storage", key: "storage", onRemove: () => removeDrive(1),
                label: storageRows > 1 ? t.builder.driveN(1) : undefined }),
              ...extraDrives.map((d, i) =>
                renderSlot({ category: "storage", key: d.key, part: d.part, onRemove: () => removeDrive(i + 2),
                  label: t.builder.driveN(i + 2) }),
              ),
            ];
            // Another drive can be added once the first one is chosen (or owned), up to four.
            if (storageRows < MAX_STORAGE && (build.storage || owned.storage)) {
              drives.push(
                <li key="add-storage" className="slot slot-more">
                  <button className="add-part" onClick={() => setStorageRows((rows) => rows + 1)}>
                    {t.builder.addDrive(storageRows, MAX_STORAGE)}
                  </button>
                </li>,
              );
            }
            return drives;
          })}
        </ul>

        <details className="card budget-card">
          <summary>
            {t.builder.budgetCard}
            {/* The button's name in italics, so it reads as the button below */}
            <InfoTip
              label={t.info.label}
              text={
                <>
                  <em>{t.budget.submit}</em> {t.info.budgetSearch}
                </>
              }
            />
          </summary>
          {/* Chosen (not owned) parts are kept: the search builds around them and they count in the budget */}
          {/* Keyed by market: a new country means a new currency, so the amount resets to
              that market's own default instead of keeping a foreign number. */}
          <BudgetForm
            key={region}
            market={region}
            owned={ownedCategories}
            kept={[
              ...SLOTS.map((s) => build[s.category]).filter((part) => part && !owned[part.category]),
              // Extra drives (storage:2–4) are kept too, each as its own part
              ...extraDrives.filter((d) => d.part && !owned[d.key]).map((d) => d.part),
            ]}
            // Owned parts whose model is known: shown in the result at 0 €
            ownedParts={[
              ...SLOTS.map((s) => build[s.category]).filter((part) => part && owned[part.category]),
              ...extraDrives.filter((d) => d.part && owned[d.key]).map((d) => d.part),
            ]}
          />
        </details>
      </section>

      {/* ---------- Sidebar: summary ---------- */}
      <aside className="builder-side">
        <div className="card preview-card">
          <PcPreview build={build} owned={owned} errorParts={errorParts} gpuTooLong={gpuTooLong} />
        </div>

        <div className="card">
          <h2>{t.builder.compatibility}</h2>
          {filledSlots === 0 ? (
            <p className="muted small">{t.builder.addPartsToCheck}</p>
          ) : (
            <ul className="issues">
              {!hasProblems && (
                <li className={`issue ${coverage.done > 0 && !hasUnknowns ? "ok" : "neutral"}`}>
                  {coverage.done === 0
                    ? t.builder.checksNone
                    : t.builder.checksSummary({ done: coverage.done, total: coverage.total })}
                  {coverage.waitingFor.length > 0
                    ? ` ${t.builder.checksWaiting({
                        parts: coverage.waitingFor.map((c) => t.categories[c]).join(", "),
                      })}`
                    : ""}
                </li>
              )}
              {sortedIssues.map((issue) => (
                <li key={issueKey(issue)} className={`issue ${issue.level}`}>
                  {{ error: "✕", warning: "!", unknown: "?" }[issue.level]} {t.issues[issue.code](issue.params)}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card">
          <div className="summary-row">
            <span className="muted">{t.builder.total}</span>
            <span className="stat-value">{formatMoney(totalCents, region, t.locale)}</span>
          </div>
          <div className="summary-row">
            <span className="muted">{t.builder.powerDraw}</span>
            <span>{watts == null ? "–" : `${powerBasisKind === "manufacturerMin" ? "≥" : "~"}${watts} W`}</span>
          </div>
          {/* Only the less obvious basis needs explaining: the GPU maker's minimum for the whole build */}
          {powerBasisKind === "manufacturerMin" && <p className="muted small">{t.builder.powerFromMinimum}</p>}
          <div className="summary-row">
            <span className="muted">{t.builder.partsChosen}</span>
            <span>
              {filledSlots} / {SLOTS.length}
            </span>
          </div>
          {ownedCategories.length > 0 && (
            <div className="summary-row">
              <span className="muted">{t.builder.ownedParts}</span>
              <span className="small">{ownedCategories.map((c) => t.categories[c]).join(", ")}</span>
            </div>
          )}
        </div>

        <div className="card">
          <h2>{t.builder.fpsTitle}</h2>
          <div className="fps-controls">
            <GamePicker
              games={GAMES}
              value={game}
              onChange={setGame}
              id="fps-game"
              labels={{
                placeholder: t.fps.gameSearch,
                searchPlaceholder: t.fps.gameSearchPlaceholder,
                noResults: t.fps.noGames,
                groupMeasured: t.fps.groupMeasured,
                groupEstimated: t.fps.groupEstimated,
              }}
            />
            <select aria-label="Resoluutio" value={resolution} onChange={(e) => setResolution(e.target.value)}>
              {gameOptions.resolutions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select aria-label="Laatu" value={preset} onChange={(e) => setPreset(e.target.value)}>
              {gameOptions.presets.map((p) => (
                <option key={p} value={p}>
                  {t.fps.settings[p] ?? p}
                </option>
              ))}
            </select>
          </div>
          {fpsRows ? (
            <>
              <p className="fps-headline">
                <span>
                  {t.fps.average}: <strong>{estimate.avg}</strong>
                </span>
                <span>
                  {t.fps.low1}: <strong>{estimate.low1 ?? "—"}</strong>
                </span>
                <span>
                  {t.fps.frameTime}: <strong>{estimate.frameMs === null ? "—" : `${estimate.frameMs.toFixed(1)} ms`}</strong>
                </span>
                <span>
                  {t.fps.lowFrameTime}: <strong>{estimate.lowFrameMs === null ? "—" : `${estimate.lowFrameMs.toFixed(1)} ms`}</strong>
                </span>
              </p>
              {estimate.low1 === null && <p className="muted small">{t.fps.noLow}</p>}
              <FpsChart rows={fpsRows} />
              <FpsTable rows={fpsMatrix} />
              {estimate.cpuBound && <p className="muted small">{t.fps.cpuBound}</p>}
              {gpuIndex.standIn && <p className="muted small">{t.fps.standIn(gpuIndex.standIn)}</p>}
              {estimate.ramBelowNeed && (
                <p className="issue-inline warning">{t.fps.ramNeed({ gb: benchmarks.games[game]?.ramNeedGb })}</p>
              )}
              <p className="muted small">{t.fps.reference({ gpu: source.gpuReference, cpu: source.cpuReference })}</p>
              <p className="muted small">{t.fps.source({ name: source.name, date: source.retrieved })}</p>
            </>
          ) : (
            <p className="muted small">{build.gpu ? t.fps.noEstimate : t.builder.chooseGpuForFps}</p>
          )}
        </div>

      </aside>

      {openSlot && (
        <PartPicker
          slot={openSlot}
          build={build}
          owned={Boolean(owned[openSlot.key])}
          region={region}
          onSelect={pickPart}
          onOwnedWithoutModel={() => markOwnedWithoutModel(openSlot.key)}
          onClose={() => setOpenSlot(null)}
        />
      )}
    </div>
  );
}
