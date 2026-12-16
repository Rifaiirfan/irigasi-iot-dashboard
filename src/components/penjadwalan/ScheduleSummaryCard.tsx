"use client";

import { Droplets } from "lucide-react";

interface ScheduleSummaryCardProps {
  activeCount: number;
  deviceCount: number;
  onlineCount: number;
  nextLabel: string | null;
  totalTarget: number;
}

export function ScheduleSummaryCard({
  activeCount,
  deviceCount,
  onlineCount,
  nextLabel,
  totalTarget,
}: ScheduleSummaryCardProps) {
  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Jadwal Penyiraman</h2>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {activeCount > 0
              ? `${activeCount}/${deviceCount} petak mengikuti jadwal • Berikutnya ${
                  nextLabel ?? "-"
                } • Target ${totalTarget.toFixed(1)} L`
              : "Belum ada petak yang mengikuti jadwal otomatis"}
          </p>
          <p className="mt-1 text-xs" style={{ color: "var(--text-muted)" }}>
            {onlineCount}/{deviceCount} petak online saat ini
          </p>
        </div>
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border"
          style={{
            backgroundColor: "var(--water-soft)",
            borderColor: "var(--border)",
            color: "var(--water)",
          }}
        >
          <Droplets className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}
