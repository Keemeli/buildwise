"use client";

import { formatMoney } from "@/lib/api";
import { exactName, partLabel } from "@/lib/labels";
import ShopBadge from "@/components/ShopBadge";
import { useT } from "@/lib/locale";
import ProductImage from "./ProductImage";

// "Prosessori"; with several drives "Tallennustila 1", "Tallennustila 2"... as in the builder.
function slotLabel(parts, i, t) {
  const { category } = parts[i];
  const same = parts.filter((p) => p.category === category);
  if (category !== "storage" || same.length < 2) return t.categories[category] ?? category;
  return t.builder.driveN(parts.slice(0, i + 1).filter((p) => p.category === category).length);
}

export default function PartsTable({ parts , market = "fi" }) {
  const t = useT();
  // Narrow screens: the table keeps readable columns and scrolls inside this box,
  // so the page itself never pans sideways.
  return (
    <div className="parts-scroll">
      <table className="parts">
        <thead>
          <tr>
            <th>{t.result.table.part}</th>
            <th>{t.result.table.product}</th>
            <th>{t.result.table.shop}</th>
            <th className="right">{t.result.table.price}</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((part, i) => (
            // A build can have several drives, so the category alone is not a unique key
            <tr key={`${part.category}-${i}`}>
              <td className="muted">{slotLabel(parts, i, t)}</td>
              <td>
                <div className="parts-product">
                  <span className="parts-thumb">
                    <ProductImage src={part.image} alt="" category={part.category} size={44} />
                  </span>
                  <span>
                    <a href={part.url} target="_blank" rel="noopener noreferrer" title={exactName(part)}>
                      {partLabel(part)}
                    </a>
                    {part.kept && <span className="kept-badge">{t.result.keptBadge}</span>}
                    {part.owned && <span className="kept-badge">{t.result.ownedBadge}</span>}
                    {/* The shop's own wording stays one line below: the label above is derived
                        from parsed specs and must never be the only name a part is known by. */}
                    {exactName(part) && exactName(part) !== partLabel(part) && (
                      <div className="muted small">{exactName(part)}</div>
                    )}
                  </span>
                </div>
              </td>
              {/* An owned part is not bought, so no shop */}
              <td className={part.owned ? "muted" : undefined}>{part.owned ? "–" : <ShopBadge shop={part.shop} />}</td>
              <td className="right">{formatMoney(part.priceCents, market, t.locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
