"use client";

import type { DeviceScheduleDraft } from "@/lib/schedule-draft";
import { NumberField } from "./NumberField";

interface ExecutionCardProps {
  executionMode: DeviceScheduleDraft["execution_mode"];
  staggerDelay: number;
  maxSolenoid: number | null;
  timeout: number;
  missedTolerance: number;
  onChange: (patch: Partial<DeviceScheduleDraft>) => void;
}

export function ExecutionCard({
  executionMode,
  staggerDelay,
  maxSolenoid,
  timeout,
  missedTolerance,
  onChange,
}: ExecutionCardProps) {
  const maxSolenoidHint =
    maxSolenoid === null
      ? "Semua solenoid boleh terbuka bersamaan"
      : `Maksimal ${maxSolenoid} solenoid terbuka bersamaan`;

  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <h3 className="font-medium text-base mb-4">Eksekusi Paralel</h3>

      <div className="space-y-4">
        {/* Mode */}
        <div>
          <p className="block text-sm font-medium mb-1.5">Mode eksekusi</p>
          <div className="flex gap-2">
            {(["paralel", "berurutan"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChange({ execution_mode: mode })}
                aria-pressed={executionMode === mode}
                className="min-h-[44px] px-4 rounded-lg border text-sm font-medium capitalize transition-colors"
                style={{
                  backgroundColor:
                    executionMode === mode ? "var(--primary)" : "var(--card)",
                  borderColor: "var(--border)",
                  color:
                    executionMode === mode
                      ? "var(--primary-fg)"
                      : "var(--text)",
                }}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        {/* Staggered open delay */}
        <div>
          <label
            htmlFor="stagger-delay"
            className="block text-sm font-medium mb-1.5"
          >
            Jeda buka solenoid
          </label>
          <div className="flex items-center gap-2">
            <NumberField
              id="stagger-delay"
              value={staggerDelay}
              min={0}
              max={60}
              onCommit={(value) =>
                onChange({ staggered_open_delay_seconds: value })
              }
              className="w-20 min-h-[44px] px-3 py-2 rounded-lg border text-sm"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>
              detik
            </span>
          </div>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Jeda antara buka solenoid pertama dan berikutnya.
          </p>
        </div>

        {/* Max solenoid open */}
        <div>
          <label
            htmlFor="max-solenoid"
            className="block text-sm font-medium mb-1.5"
          >
            Maks solenoid terbuka{" "}
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              (opsional)
            </span>
          </label>
          <input
            id="max-solenoid"
            type="number"
            value={maxSolenoid ?? ""}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === "") {
                onChange({ max_solenoid_open: null });
                return;
              }
              const value = Number(raw);
              if (Number.isInteger(value) && value >= 1 && value <= 100) {
                onChange({ max_solenoid_open: value });
              }
            }}
            min="1"
            max="100"
            placeholder="Tanpa batas"
            className="w-32 min-h-[44px] px-3 py-2 rounded-lg border text-sm"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          />
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            {maxSolenoidHint}
          </p>
        </div>

        {/* Timeout per plant */}
        <div>
          <label
            htmlFor="timeout-plant"
            className="block text-sm font-medium mb-1.5"
          >
            Timeout per petak
          </label>
          <div className="flex items-center gap-2">
            <NumberField
              id="timeout-plant"
              value={timeout}
              min={1}
              max={1440}
              onCommit={(value) =>
                onChange({ timeout_per_plant_minutes: value })
              }
              className="w-24 min-h-[44px] px-3 py-2 rounded-lg border text-sm"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>
              menit
            </span>
          </div>
        </div>

        {/* Toleransi terlewat */}
        <div>
          <label
            htmlFor="missed-tolerance"
            className="block text-sm font-medium mb-1.5"
          >
            Toleransi terlewat
          </label>
          <div className="flex items-center gap-2">
            <NumberField
              id="missed-tolerance"
              value={missedTolerance}
              min={0}
              max={240}
              onCommit={(value) =>
                onChange({ missed_tolerance_minutes: value })
              }
              className="w-20 min-h-[44px] px-3 py-2 rounded-lg border text-sm"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>
              menit
            </span>
          </div>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            Batas waktu sebelum sesi dianggap terlewat.
          </p>
        </div>
      </div>
    </div>
  );
}
