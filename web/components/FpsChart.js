"use client";

import { useT } from "@/lib/locale";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Draws the FPS range as bars: an invisible bar from 0 to min,
// with a visible bar from min to max stacked on top.
export default function FpsChart({ fps }) {
  const t = useT();
  const data = fps.map((row) => ({
    label: `${row.resolution} ${t.fps.settings[row.settings] ?? row.settings}`,
    base: row.min,
    range: row.max - row.min,
    min: row.min,
    max: row.max,
  }));

  return (
    <div style={{ width: "100%", height: 260 }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 20, right: 20 }}>
          {/* Colours come from the theme tokens in globals.css */}
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
          <XAxis type="number" stroke="var(--muted)" />
          <YAxis type="category" dataKey="label" width={110} stroke="var(--muted)" />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{ background: "var(--card)", border: "1px solid var(--border-strong)", color: "var(--text)" }}
            formatter={(_, __, item) => [`${item.payload.min}–${item.payload.max} FPS`, t.fps.estimate]}
          />
          <Bar dataKey="base" stackId="fps" fill="transparent" tooltipType="none" isAnimationActive={false} />
          <Bar dataKey="range" stackId="fps" fill="var(--accent)" radius={[0, 6, 6, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
