"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "motion/react";
import { MOTION_DURATION, MOTION_EASE_OUT } from "@/lib/design-tokens";

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  className?: string;
}

export function AnimatedNumber({
  value,
  decimals = 2,
  className = "",
}: AnimatedNumberProps) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = value;

    // Jangan animasikan perubahan sangat kecil atau jika reduced-motion aktif
    if (prefersReduced || Math.abs(value - prev) < 0.01) {
      setDisplay(value);
      return;
    }

    const controls = animate(prev, value, {
      duration: MOTION_DURATION.count,
      ease: MOTION_EASE_OUT,
      onUpdate: (latest) => setDisplay(latest),
    });

    return () => controls.stop();
  }, [value, prefersReduced]);

  return (
    <span className={`tabular-nums ${className}`}>
      {display.toFixed(decimals)}
    </span>
  );
}
