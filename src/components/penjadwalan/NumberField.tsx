"use client";

import { useState } from "react";

interface NumberFieldProps {
  id?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  onCommit: (value: number) => void;
}

function clamp(value: number, min?: number, max?: number): number {
  let result = value;
  if (min !== undefined && result < min) result = min;
  if (max !== undefined && result > max) result = max;
  return result;
}

/**
 * Input angka dengan state teks lokal agar pengguna bisa mengetik desimal
 * ("0.", "0.5") tanpa nilai langsung dipaksa oleh parent. Nilai hanya
 * dikirim ke parent saat valid, dan di-clamp saat blur.
 */
export function NumberField({
  id,
  value,
  min,
  max,
  step = 1,
  placeholder,
  ariaLabel,
  className,
  style,
  onCommit,
}: NumberFieldProps) {
  const [text, setText] = useState(String(value));
  const [lastValue, setLastValue] = useState(value);
  const [focused, setFocused] = useState(false);

  // Sinkronkan nilai dari parent saat tidak sedang diedit (render-phase
  // adjustment, bukan effect, agar tidak memicu cascading render).
  if (value !== lastValue) {
    setLastValue(value);
    if (!focused) {
      setText(String(value));
    }
  }

  const commitIfValid = (raw: string): boolean => {
    if (raw.trim() === "") return false;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return false;
    if (min !== undefined && parsed < min) return false;
    if (max !== undefined && parsed > max) return false;
    onCommit(parsed);
    return true;
  };

  return (
    <input
      id={id}
      type="number"
      inputMode="decimal"
      value={text}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={(event) => {
        setFocused(true);
        event.currentTarget.select();
      }}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        commitIfValid(raw);
      }}
      onBlur={() => {
        setFocused(false);
        const parsed = Number(text);
        const next =
          text.trim() !== "" && Number.isFinite(parsed)
            ? clamp(parsed, min, max)
            : value;
        onCommit(next);
        setText(String(next));
      }}
      className={className}
      style={style}
    />
  );
}
