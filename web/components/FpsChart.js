"use client";

import { useT } from "@/lib/locale";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Average and 1% low side by side. Two bars rather than one range: the floor is the number
// that decides whether a game feels smooth, so it gets a bar and a label of its own instead
// of being implied by the bottom of a range. A combination the source has no low for draws
// no second bar, and the line above the chart says why.
export default function FpsChart({ rows }) {
  const t = useT();
  const data = rows.map((row) => ({
    label: row.label,
    avg: row.avg,
    low: row.low ?? null,
  }));

  // Frame time in the tooltip, next to the frame rate it belongs to: 1000 / fps.
  const ms = (fps) => (typeof fps === "number" && fps > 0 ? `${(1000 / fps).toFixed(1)} ms` : "—");

  return (
    <div style={{ width: "100%", height: 260 }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
          {/* Colours come from the theme tokens in globals.css */}
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
          <XAxis type="number" stroke="var(--muted)" />
          <YAxis type="category" dataKey="label" width={130} stroke="var(--muted)" />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{ background: "var(--card)", border: "1px solid var(--border-strong)", color: "var(--text)" }}
            formatter={(value, name) => [value === null || value === undefined ? "—" : `${value} FPS · ${ms(value)}`, name]}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="avg" name={t.fps.average} fill="var(--accent)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
          <Bar dataKey="low" name={t.fps.low1} fill="var(--muted)" radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
