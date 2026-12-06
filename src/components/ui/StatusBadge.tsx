"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { MOTION_DURATION, MOTION_EASE_OUT } from "@/lib/design-tokens";

interface OnlineBadgeProps {
  online: boolean;
}

export function OnlineBadge({ online }: OnlineBadgeProps) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium"
      style={{
        borderColor: online ? "var(--primary)" : "var(--border)",
        backgroundColor: online ? "var(--primary-soft)" : "var(--bg-subtle)",
        color: online ? "var(--primary)" : "var(--text-muted)",
      }}
    >
      <span
        className={`h-2 w-2 rounded-full ${online ? "animate-online-dot" : ""}`}
        style={{
          backgroundColor: online ? "var(--primary)" : "var(--text-muted)",
        }}
      />
      {online ? "Online" : "Offline"}
    </span>
  );
}

interface ValveStatusBadgeProps {
  online: boolean;
  isOpen: boolean;
}

export function ValveStatusBadge({ online, isOpen }: ValveStatusBadgeProps) {
  const prefersReduced = useReducedMotion();
  const stateKey = !online ? "offline" : isOpen ? "open" : "closed";

  const config =
    stateKey === "offline"
      ? {
          label: "OFF (Offline)",
          bg: "var(--amber-soft)",
          color: "var(--amber)",
          border: "var(--amber)",
        }
      : stateKey === "open"
      ? {
          label: "TERBUKA",
          bg: "var(--primary-soft)",
          color: "var(--primary)",
          border: "var(--primary)",
        }
      : {
          label: "TERTUTUP",
          bg: "var(--bg-subtle)",
          color: "var(--text-muted)",
          border: "var(--border)",
        };

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.span
        key={stateKey}
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
        transition={{
          duration: MOTION_DURATION.micro,
          ease: MOTION_EASE_OUT,
        }}
        className="inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold tracking-wide"
        style={{
          backgroundColor: config.bg,
          color: config.color,
          borderColor: config.border,
        }}
      >
        {config.label}
      </motion.span>
    </AnimatePresence>
  );
}
