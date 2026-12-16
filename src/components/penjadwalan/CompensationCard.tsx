"use client";

import { Wind } from "lucide-react";
import type { DeviceScheduleDraft } from "@/lib/schedule-draft";
import { NumberField } from "./NumberField";

interface CompensationCardProps {
  enabled: boolean;
  maxPct: number;
  onChange: (patch: Partial<DeviceScheduleDraft>) => void;
}

export function CompensationCard({
  enabled,
  maxPct,
  onChange,
}: CompensationCardProps) {
  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between mb-3 gap-3">
        <h3 className="font-medium text-base">Kompensasi Defisit</h3>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Aktifkan kompensasi defisit"
          onClick={() => onChange({ compensation_enabled: !enabled })}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-1 focus:outline-none focus:ring-2"
        >
          <Wind
            className="h-4 w-4"
            style={{ color: enabled ? "var(--water)" : "var(--text-muted)" }}
          />
          <span className="text-sm" style={{ color: "var(--text-muted)" }}>
            {enabled ? "Aktif" : "Nonaktif"}
          </span>
          <span
            aria-hidden="true"
            className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
            style={{ backgroundColor: enabled ? "var(--primary)" : "#d1d5db" }}
          >
            <span
              className={`absolute left-1 h-4 w-4 rounded-full bg-white transition-transform ${
                enabled ? "translate-x-5" : ""
              }`}
            />
          </span>
        </button>
      </div>

      {enabled && (
        <div className="mb-3">
          <label
            htmlFor="max-compensation"
            className="block text-sm font-medium mb-1.5"
          >
            Maks kompensasi
          </label>
          <div className="flex items-center gap-2">
            <NumberField
              id="max-compensation"
              value={maxPct}
              min={0}
              max={100}
              onCommit={(value) =>
                onChange({ max_compensation_pct: value })
              }
              className="w-20 min-h-[44px] px-3 py-2 rounded-lg border text-sm"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
            <span className="text-sm" style={{ color: "var(--text-muted)" }}>
              % dari base
            </span>
          </div>
        </div>
      )}

      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
        Kompensasi ditambahkan ketika sesi sebelumnya kekurangan volume.
        Terbatas maksimal {enabled ? maxPct : 0}% dari base target.
      </p>
    </div>
  );
}
