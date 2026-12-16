"use client";

import { useMemo } from "react";
import type { Session } from "@/lib/types";
import type { DeviceScheduleDraft } from "@/lib/schedule-draft";
import { formatScheduleDays } from "@/lib/format";

interface PlanPreviewCardProps {
  drafts: DeviceScheduleDraft[];
  sessions: Session[];
}

interface PreviewRow {
  id: string;
  name: string;
  base: number;
  deficit: number;
  compensation: number;
  target: number;
}

export function PlanPreviewCard({ drafts, sessions }: PlanPreviewCardProps) {
  const stats = useMemo(() => {
    const rows: PreviewRow[] = drafts.map((draft) => {
      const lastSession = sessions.find(
        (session) =>
          session.device_id === draft.id &&
          session.status === "completed" &&
          session.source !== "manual"
      );

      const base = draft.base_target_liter;
      const deficit = lastSession
        ? Math.max(0, base - (lastSession.actual_liter ?? 0))
        : 0;
      const maxCompensation =
        base * (draft.compensation_enabled ? draft.max_compensation_pct : 0) / 100;
      const compensation = Math.min(deficit, maxCompensation);
      const dailyLimit = draft.daily_limit_liter ?? Number.POSITIVE_INFINITY;
      const target = Math.min(base + compensation, dailyLimit);

      return {
        id: draft.id,
        name: draft.name,
        base,
        deficit,
        compensation,
        target,
      };
    });

    const totalBase = rows.reduce((sum, row) => sum + row.base, 0);
    const totalCompensation = rows.reduce(
      (sum, row) => sum + row.compensation,
      0
    );
    const totalTarget = rows.reduce((sum, row) => sum + row.target, 0);

    const first = drafts[0];
    const maxSolenoid =
      first?.max_solenoid_open === null
        ? drafts.length
        : Math.min(first?.max_solenoid_open ?? drafts.length, drafts.length);

    return {
      rows,
      totalBase,
      totalCompensation,
      totalTarget,
      time: first?.schedule_time ?? "-",
      days: formatScheduleDays(first?.schedule_days ?? []),
      mode: first?.execution_mode ?? "paralel",
      maxSolenoid,
    };
  }, [drafts, sessions]);

  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-medium text-base">Pratinjau Plan</h3>
      </div>

      {/* Header */}
      <div
        className="border-b pb-2 mb-3"
        style={{ borderColor: "var(--border)" }}
      >
        <p className="font-medium">
          {stats.time} WIB • {stats.days}
        </p>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          Mode: {stats.mode} (maks {stats.maxSolenoid} solenoid) •{" "}
          {stats.rows.length} petak
        </p>
      </div>

      {stats.rows.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          Belum ada petak yang mengikuti jadwal.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr
                className="border-b"
                style={{ borderColor: "var(--border)" }}
              >
                <th className="px-2 py-1.5">Petak</th>
                <th className="px-2 py-1.5">Base</th>
                <th className="px-2 py-1.5">Defisit</th>
                <th className="px-2 py-1.5">Kompensasi</th>
                <th className="px-2 py-1.5 text-right">Target</th>
              </tr>
            </thead>
            <tbody>
              {stats.rows.map((row) => (
                <tr
                  key={row.id}
                  className="border-b"
                  style={{ borderColor: "var(--border)" }}
                >
                  <td className="px-2 py-1.5">{row.name}</td>
                  <td className="px-2 py-1.5">{row.base.toFixed(2)} L</td>
                  <td className="px-2 py-1.5">{row.deficit.toFixed(2)} L</td>
                  <td className="px-2 py-1.5">
                    {row.compensation > 0
                      ? `${row.compensation.toFixed(2)} L`
                      : "-"}
                  </td>
                  <td className="px-2 py-1.5 text-right font-semibold">
                    {row.target.toFixed(2)} L
                  </td>
                </tr>
              ))}
              <tr
                className="border-t font-bold"
                style={{ borderColor: "var(--border)" }}
              >
                <td className="px-2 py-1.5">TOTAL</td>
                <td className="px-2 py-1.5">{stats.totalBase.toFixed(2)} L</td>
                <td className="px-2 py-1.5"></td>
                <td
                  className="px-2 py-1.5"
                  style={{ color: "var(--water)" }}
                >
                  +{stats.totalCompensation.toFixed(2)} L
                </td>
                <td className="px-2 py-1.5 text-right">
                  <span style={{ color: "var(--water)" }}>
                    {stats.totalTarget.toFixed(2)} L
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
        Estimasi dihitung dari base target, defisit sesi otomatis terakhir, dan
        batas kompensasi. Nilai akhir ditentukan server saat jadwal dijalankan.
      </p>
    </div>
  );
}
