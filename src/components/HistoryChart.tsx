"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { Reading } from "@/lib/types";
import { MOTION_DURATION, MOTION_EASE_OUT } from "@/lib/design-tokens";

interface HistoryChartProps {
  readings: Reading[];
  selectedDeviceId: string;
}

type PointLimit = 15 | 30 | 60;

export function HistoryChart({
  readings,
  selectedDeviceId,
}: HistoryChartProps) {
  const prefersReduced = useReducedMotion();
  const [limit, setLimit] = useState<PointLimit>(30);

  const filtered = readings
    .filter((r) => r.device_id === selectedDeviceId)
    .slice(-limit);

  if (filtered.length < 2) {
    return (
      <div
        className="flex h-48 items-center justify-center rounded-lg border border-dashed text-sm px-4 text-center"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "var(--bg-subtle)",
          color: "var(--text-muted)",
        }}
      >
        Belum cukup data riwayat untuk grafik ({selectedDeviceId}).
      </div>
    );
  }

  const width = 640;
  const height = 200;
  const padX = 36;
  const padY = 18;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxLiter = Math.max(...filtered.map((r) => r.session_liter), 0.5);
  const maxFlow = Math.max(...filtered.map((r) => r.flow_lpm), 1);

  const literPathD = filtered
    .map((r, i) => {
      const x = padX + (i / (filtered.length - 1)) * plotW;
      const y = padY + plotH - (r.session_liter / maxLiter) * plotH;
      return `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");

  const flowPathD = filtered
    .map((r, i) => {
      const x = padX + (i / (filtered.length - 1)) * plotW;
      const y = padY + plotH - (r.flow_lpm / maxFlow) * plotH;
      return `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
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
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-4 text-xs"
          style={{ color: "var(--text-muted)" }}
        >
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: "var(--water)" }}
            />
            Volume (maks {maxLiter.toFixed(2)} L)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: "var(--primary)" }}
            />
            Debit (maks {maxFlow.toFixed(2)} L/mnt)
          </span>
        </div>

        <div
          className="inline-flex rounded-lg border p-0.5"
          style={{
            borderColor: "var(--border)",
            backgroundColor: "var(--bg-subtle)",
          }}
        >
          {([15, 30, 60] as PointLimit[]).map((val) => {
            const active = limit === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => setLimit(val)}
                className="min-h-[32px] rounded-md px-2.5 text-xs font-medium tabular-nums transition-opacity cursor-pointer"
                style={{
                  backgroundColor: active ? "var(--card)" : "transparent",
                  color: active ? "var(--text)" : "var(--text-muted)",
                }}
              >
                {val} titik
              </button>
            );
          })}
        </div>
      </div>

      <motion.svg
        key={`${selectedDeviceId}-${limit}`}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-48 overflow-visible"
        role="img"
        aria-label="Grafik riwayat liter dan debit"
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0.4 }}
        animate={{ opacity: 1 }}
        transition={{
          duration: MOTION_DURATION.transition,
          ease: MOTION_EASE_OUT,
        }}
      >
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={padX}
            y1={padY + plotH * ratio}
            x2={width - padX}
            y2={padY + plotH * ratio}
            stroke="var(--border)"
            strokeWidth="1"
          />
        ))}
        <line
          x1={padX}
          y1={padY + plotH}
          x2={width - padX}
          y2={padY + plotH}
          stroke="var(--border)"
          strokeWidth="1.5"
        />
        <line
          x1={padX}
          y1={padY}
          x2={padX}
          y2={padY + plotH}
          stroke="var(--border)"
          strokeWidth="1.5"
        />

        <motion.path
          d={flowPathD}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2"
          strokeDasharray="4 3"
          initial={prefersReduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{
            duration: MOTION_DURATION.chart,
            ease: MOTION_EASE_OUT,
          }}
        />
        <motion.path
          d={literPathD}
          fill="none"
          stroke="var(--water)"
          strokeWidth="2.5"
          initial={prefersReduced ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{
            duration: MOTION_DURATION.chart,
            ease: MOTION_EASE_OUT,
          }}
        />

        <text
          x={padX}
          y={height - 2}
          fontSize="10"
          fill="var(--text-muted)"
          className="tabular-nums"
        >
          {firstTime}
        </text>
        <text
          x={width - padX}
          y={height - 2}
          fontSize="10"
          fill="var(--text-muted)"
          textAnchor="end"
          className="tabular-nums"
        >
          {lastTime}
        </text>
      </motion.svg>
    </div>
  );
}
