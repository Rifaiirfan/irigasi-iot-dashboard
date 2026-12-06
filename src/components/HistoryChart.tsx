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
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
        Belum cukup data riwayat untuk grafik ({selectedDeviceId}).
      </div>
    );
  }

  const width = 640;
  const height = 200;
  const padX = 36;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxLiter = Math.max(
    ...filtered.map((r) => r.session_liter),
    0.5
  );
  const maxFlow = Math.max(
    ...filtered.map((r) => r.flow_lpm),
    1
  );

  const literPoints = filtered
    .map((r, i) => {
      const x = padX + (i / (filtered.length - 1)) * plotW;
      const y = padY + plotH - (r.session_liter / maxLiter) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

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
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
          Total Liter Sesi (maks {maxLiter.toFixed(2)} L)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
          Debit (maks {maxFlow.toFixed(2)} L/mnt)
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-48 overflow-visible"
        role="img"
        aria-label="Grafik riwayat liter dan debit"
      >
        <line
          x1={padX}
          y1={padY + plotH}
          x2={width - padX}
          y2={padY + plotH}
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        <line
          x1={padX}
          y1={padY}
          x2={padX}
          y2={padY + plotH}
          stroke="#cbd5e1"
          strokeWidth="1"
        />
        <polyline
          fill="none"
          stroke="#0ea5e9"
          strokeWidth="2"
          strokeDasharray="4 3"
          points={flowPoints}
        />
        <polyline
          fill="none"
          stroke="#059669"
          strokeWidth="2.5"
          points={literPoints}
        />
        <text x={padX} y={height - 2} fontSize="10" fill="#64748b">
          {firstTime}
        </text>
        <text
          x={width - padX}
          y={height - 2}
          fontSize="10"
          fill="#64748b"
          textAnchor="end"
        >
          {lastTime}
        </text>
      </svg>
    </div>
  );
}
