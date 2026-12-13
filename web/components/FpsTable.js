"use client";

import { useT } from "@/lib/locale";

// The numbers benchmark sites put in a table, in the same order: frame rate first, then the
// frame time it corresponds to. Frame time is the second column pair because it is what the
// eye feels — 8.3 ms is smooth, 16.7 ms is "one frame in a hundred lagged". Both times are
// computed from the frame rates (1000 / fps), never measured separately, and the caption
// below the table says so.
//
// A combination without a source row keeps its cells empty rather than dropping the row: an
// absent measurement is information, and hiding it would make the table look complete.
export default function FpsTable({ rows }) {
  const t = useT();
  if (!rows?.length) return null;

  const ms = (value) => (value === null || value === undefined ? "—" : `${Number(value).toFixed(1)} ms`);

  return (
    <div className="fps-table-wrap">
      <table className="parts fps-table">
        <thead>
          <tr>
            <th>{t.fps.tableSettings}</th>
            <th className="right">{t.fps.average}</th>
            <th className="right">{t.fps.low1}</th>
            <th className="right">{t.fps.frameTime}</th>
            <th className="right">{t.fps.lowFrameTime}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className={row.current ? "current" : undefined}>
              <td>{row.label}</td>
              <td className="right">{row.avg === null || row.avg === undefined ? "—" : `${row.avg} fps`}</td>
              <td className="right">{row.low1 === null || row.low1 === undefined ? "—" : `${row.low1} fps`}</td>
              <td className="right">{ms(row.frameMs)}</td>
              <td className="right">{ms(row.lowFrameMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">{t.fps.frameTimeNote}</p>
    </div>
  );
}
