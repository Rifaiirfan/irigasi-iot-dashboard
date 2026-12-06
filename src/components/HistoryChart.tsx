"use client";

import type { Reading } from "@/lib/types";

interface HistoryChartProps {
  readings: Reading[];
  selectedDeviceId: string;
}

export function HistoryChart({
  readings,
  selectedDeviceId,
}: HistoryChartProps) {
  const filtered = readings.filter((r) => r.device_id === selectedDeviceId);

  if (filtered.length < 2) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-white/15 bg-white/[0.02] text-sm text-slate-400">
        Belum cukup data riwayat untuk grafik ({selectedDeviceId}).
      </div>
    );
  }

  const width = 640;
  const height = 210;
  const padX = 36;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxLiter = Math.max(...filtered.map((r) => r.session_liter), 0.5);
  const maxFlow = Math.max(...filtered.map((r) => r.flow_lpm), 1);

  const literCoords = filtered.map((r, i) => {
    const x = padX + (i / (filtered.length - 1)) * plotW;
    const y = padY + plotH - (r.session_liter / maxLiter) * plotH;
    return { x, y };
  });

  const literPoints = literCoords
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");

  const areaPoints = `${padX},${padY + plotH} ${literPoints} ${
    literCoords[literCoords.length - 1].x.toFixed(1)
  },${padY + plotH}`;

  const flowPoints = filtered
    .map((r, i) => {
      const x = padX + (i / (filtered.length - 1)) * plotW;
      const y = padY + plotH - (r.flow_lpm / maxFlow) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const firstTime = new Date(filtered[0].recorded_at).toLocaleTimeString(
    "id-ID",
    { hour: "2-digit", minute: "2-digit" }
  );
  const lastTime = new Date(
    filtered[filtered.length - 1].recorded_at
  ).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
          Total Liter Sesi (maks {maxLiter.toFixed(2)} L)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-violet-400 shadow-[0_0_8px_#a78bfa]" />
          Debit (maks {maxFlow.toFixed(2)} L/mnt)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible"
        role="img"
        aria-label="Grafik riwayat liter dan debit"
      >
        <defs>
          <linearGradient id="literGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={padX}
            y1={padY + plotH * ratio}
            x2={width - padX}
            y2={padY + plotH * ratio}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="1"
          />
        ))}
        <line
          x1={padX}
          y1={padY + plotH}
          x2={width - padX}
          y2={padY + plotH}
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1"
        />
        <line
          x1={padX}
          y1={padY}
          x2={padX}
          y2={padY + plotH}
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1"
        />
        <polygon fill="url(#literGrad)" points={areaPoints} />
        <polyline
          fill="none"
          stroke="#a78bfa"
          strokeWidth="2"
          strokeDasharray="4 3"
          points={flowPoints}
        />
        <polyline
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2.8"
          points={literPoints}
        />
        <text x={padX} y={height - 2} fontSize="10" fill="#94a3b8">
          {firstTime}
        </text>
        <text
          x={width - padX}
          y={height - 2}
          fontSize="10"
          fill="#94a3b8"
          textAnchor="end"
        >
          {lastTime}
        </text>
      </svg>
    </div>
  );
}
