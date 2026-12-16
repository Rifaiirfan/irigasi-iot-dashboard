"use client";

interface SwitchProps {
  checked: boolean;
  onChange: () => void;
  ariaLabel: string;
  /** Teks di kiri sakelar (opsional). */
  label?: string;
  /** Ikon di kiri teks (opsional). */
  icon?: React.ReactNode;
}

/**
 * Sakelar on/off dengan animasi geser dan umpan balik tekan.
 * Memakai role="switch" agar terbaca benar oleh pembaca layar.
 */
export function Switch({ checked, onChange, ariaLabel, label, icon }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onChange}
      className="btn btn-quiet inline-flex min-h-[44px] items-center gap-2 rounded-lg px-1.5 focus:outline-none"
    >
      {icon}
      {label && (
        <span className="text-sm" style={{ color: "var(--text-muted)" }}>
          {label}
        </span>
      )}
      <span
        aria-hidden="true"
        className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200"
        style={{ backgroundColor: checked ? "var(--primary)" : "var(--border)" }}
      >
        <span
          className="absolute left-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
          style={{
            transform: checked ? "translateX(20px)" : "translateX(0)",
          }}
        />
      </span>
    </button>
  );
}
