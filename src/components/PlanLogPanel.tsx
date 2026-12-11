"use client";

import type { DecisionLog, Device, IrrigationPlan } from "@/lib/types";
import { formatWibClock, formatWibDateTime } from "@/lib/format";
import {
  PLAN_STATUS_LABEL,
  SKIP_REASON_LABEL,
} from "@/lib/irrigation/labels";

interface PlanLogPanelProps {
  devices: Device[];
  plans: IrrigationPlan[];
  decisionLogs: DecisionLog[];
  today: string;
}

function statusColor(status: string): string {
  switch (status) {
    case "active":
      return "var(--water)";
    case "completed":
      return "var(--teal)";
    case "skipped":
      return "var(--amber)";
    default:
      return "var(--text-muted)";
  }
}

export function PlanLogPanel({
  devices,
  plans,
  decisionLogs,
  today,
}: PlanLogPanelProps) {
  const deviceName = (id: string) =>
    devices.find((device) => device.id === id)?.name ?? id;

  return (
    <div className="space-y-5">
      <section
        className="rounded-xl border p-4 sm:p-5 space-y-3"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div>
          <h2 className="font-display text-base font-bold">
            Plan Otomatis Hari Ini
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            Jadwal {today} WIB. Plan dibangun saat perangkat melakukan poll.
          </p>
        </div>

        {plans.length === 0 ? (
          <p className="text-sm py-3" style={{ color: "var(--text-muted)" }}>
            Belum ada plan otomatis untuk hari ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr
                  className="border-b text-xs uppercase"
                  style={{
                    borderColor: "var(--border)",
                    color: "var(--text-muted)",
                  }}
                >
                  <th className="py-2.5 pr-3">Petak</th>
                  <th className="py-2.5 pr-3">Jam (WIB)</th>
                  <th className="py-2.5 pr-3">Target (L)</th>
                  <th className="py-2.5 pr-3">Base / Defisit / Komp.</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5">Keterangan</th>
                </tr>
              </thead>
              <tbody
                className="divide-y"
                style={{ borderColor: "var(--border)" }}
              >
                {plans.map((plan) => (
                  <tr key={plan.id}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold">{deviceName(plan.device_id)}</p>
                      <p
                        className="text-[11px]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {plan.device_id}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {formatWibClock(plan.scheduled_at)}
                    </td>
                    <td
                      className="py-2.5 pr-3 font-semibold tabular-nums"
                      style={{ color: "var(--water)" }}
                    >
                      {plan.target_liter.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {plan.base_liter.toFixed(2)} /{" "}
                      {plan.deficit_liter.toFixed(2)} /{" "}
                      {plan.compensation_liter.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className="inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          borderColor: statusColor(plan.status),
                          color: statusColor(plan.status),
                        }}
                      >
                        {PLAN_STATUS_LABEL[plan.status] ?? plan.status}
                      </span>
                    </td>
                    <td
                      className="py-2.5 text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {plan.skip_reason
                        ? SKIP_REASON_LABEL[plan.skip_reason] ?? plan.skip_reason
                        : plan.target_liter >= plan.daily_limit_liter
                        ? "Dibatasi batas harian"
                        : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section
        className="rounded-xl border p-4 sm:p-5 space-y-3"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div>
          <h2 className="font-display text-base font-bold">
            Log Keputusan Target
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            Alasan target hari ini: base, defisit sesi terakhir, kompensasi,
            dan batas harian.
          </p>
        </div>

        {decisionLogs.length === 0 ? (
          <p className="text-sm py-3" style={{ color: "var(--text-muted)" }}>
            Belum ada log keputusan untuk hari ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr
                  className="border-b text-xs uppercase"
                  style={{
                    borderColor: "var(--border)",
                    color: "var(--text-muted)",
                  }}
                >
                  <th className="py-2.5 pr-3">Waktu</th>
                  <th className="py-2.5 pr-3">Petak</th>
                  <th className="py-2.5 pr-3">Base</th>
                  <th className="py-2.5 pr-3">Defisit</th>
                  <th className="py-2.5 pr-3">Kompensasi</th>
                  <th className="py-2.5 pr-3">Target</th>
                  <th className="py-2.5 pr-3">Batas</th>
                  <th className="py-2.5">Catatan</th>
                </tr>
              </thead>
              <tbody
                className="divide-y"
                style={{ borderColor: "var(--border)" }}
              >
                {decisionLogs.map((log) => (
                  <tr key={log.id}>
                    <td
                      className="py-2.5 pr-3 tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {formatWibDateTime(log.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold">
                      {deviceName(log.device_id)}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {log.base_liter.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {log.deficit_liter.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {log.compensation_liter.toFixed(2)}
                    </td>
                    <td
                      className="py-2.5 pr-3 font-semibold tabular-nums"
                      style={{ color: "var(--water)" }}
                    >
                      {log.target_liter.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">
                      {log.daily_limit_liter.toFixed(2)}
                    </td>
                    <td
                      className="py-2.5 text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {log.capped ? "Dibatasi batas harian" : "Normal"}
                      {log.inputs?.offlineAtSchedule
                        ? " • offline saat jadwal"
                        : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
