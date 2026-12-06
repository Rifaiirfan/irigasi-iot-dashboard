"use client";

import { motion, useReducedMotion } from "motion/react";
import { Check, CheckCircle2, Clock, Droplets } from "lucide-react";
import { MOTION_DURATION, MOTION_EASE_OUT } from "@/lib/design-tokens";

export type CommandPhase = "waiting" | "received" | "running" | "done";

interface CommandStepperProps {
  phase: CommandPhase;
  deviceId: string;
}

const STEPS: { key: CommandPhase; label: string; Icon: typeof Clock }[] = [
  { key: "waiting", label: "Menunggu", Icon: Clock },
  { key: "received", label: "Diterima", Icon: Check },
  { key: "running", label: "Berjalan", Icon: Droplets },
  { key: "done", label: "Selesai", Icon: CheckCircle2 },
];

export function CommandStepper({ phase, deviceId }: CommandStepperProps) {
  const prefersReduced = useReducedMotion();
  const activeIdx = STEPS.findIndex((s) => s.key === phase);

  return (
    <div
      className="rounded-xl border p-3"
      style={{
        backgroundColor: "var(--bg-subtle)",
        borderColor: "var(--border)",
      }}
    >
      <p className="mb-2.5 text-xs font-medium" style={{ color: "var(--text-muted)" }}>
        Status perintah terakhir ({deviceId})
      </p>
      <div className="grid grid-cols-4 gap-1.5">
        {STEPS.map((step, idx) => {
          const reached = idx <= activeIdx;
          const isCurrent = idx === activeIdx;
          const Icon = step.Icon;
          return (
            <motion.div
              key={step.key}
              initial={false}
              animate={{
                opacity: reached ? 1 : 0.45,
                scale: isCurrent && !prefersReduced ? 1.02 : 1,
              }}
              transition={{
                duration: MOTION_DURATION.transition,
                ease: MOTION_EASE_OUT,
              }}
              className="flex flex-col items-center gap-1 rounded-lg border px-1.5 py-2 text-center"
              style={{
                backgroundColor: reached ? "var(--card)" : "transparent",
                borderColor: isCurrent ? "var(--primary)" : "var(--border)",
                color: isCurrent ? "var(--primary)" : "var(--text)",
              }}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="text-[11px] font-medium leading-tight">
                {step.label}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
