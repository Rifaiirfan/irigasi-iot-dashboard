"use client";

import { motion, useReducedMotion } from "motion/react";
import { AlertTriangle } from "lucide-react";
import { MOTION_DURATION, MOTION_EASE_OUT } from "@/lib/design-tokens";

interface VolumeProgressProps {
  actual: number;
  target: number;
}

export function VolumeProgress({ actual, target }: VolumeProgressProps) {
  const prefersReduced = useReducedMotion();
  const safeTarget = target > 0 ? target : 1;
  const ratio = Math.min(1, Math.max(0, actual / safeTarget));
  const overTarget = target > 0 && actual > target;

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
        <span style={{ color: "var(--text-muted)" }}>Volume sesi</span>
        <div className="flex items-center gap-2">
          {overTarget && (
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--amber-soft)",
                color: "var(--amber)",
              }}
            >
              <AlertTriangle className="h-3 w-3" />
              lewat target
            </span>
          )}
          <span
            className="font-semibold tabular-nums"
            style={{ color: "var(--text)" }}
          >
            {actual.toFixed(2)} / {target.toFixed(2)} L
          </span>
        </div>
      </div>

      <div
        className="h-2.5 w-full overflow-hidden rounded-sm"
        style={{ backgroundColor: "var(--bg-subtle)" }}
      >
        <motion.div
          className="h-full w-full origin-left rounded-sm"
          initial={false}
          animate={{ scaleX: ratio }}
          transition={
            prefersReduced
              ? { duration: 0.1 }
              : { duration: MOTION_DURATION.transition, ease: MOTION_EASE_OUT }
          }
          style={{
            backgroundColor: overTarget ? "var(--amber)" : "var(--water)",
          }}
        />
      </div>
    </div>
  );
}
