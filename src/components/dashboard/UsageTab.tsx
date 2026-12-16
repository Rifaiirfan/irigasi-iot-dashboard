"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ClipboardList } from "lucide-react";
import { useDashboard } from "./DashboardContext";
import { calcDiffPercent, formatWibDateTime } from "@/lib/format";
import { isDeviceOnline } from "@/lib/device";
import type { Session } from "@/lib/types";
import { ErrorBox, TabSkeleton } from "./HistoryTab";

function currentWibMonth(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}`;
}

export function UsageTab() {
  const { devices, loading, error } = useDashboard();
  const [usageMonth, setUsageMonth] = useState<string>(() => currentWibMonth());
  const [monthSessions, setMonthSessions] = useState<Session[]>([]);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    if (!usageMonth) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setFetching(true);
      setFetchError(null);
    });

    const load = async () => {
      try {
        const res = await fetch(
          `/api/sessions?month=${encodeURIComponent(usageMonth)}&limit=500`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          if (!cancelled) setFetchError("Gagal memuat pemakaian bulan ini.");
          return;
        }
        const json = (await res.json()) as { sessions?: Session[] };
        if (!cancelled) setMonthSessions(json.sessions ?? []);
      } catch {
        if (!cancelled) setFetchError("Koneksi gagal saat memuat pemakaian.");
      } finally {
        if (!cancelled) setFetching(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [usageMonth]);

  const usageRows = useMemo(() => {
    return devices.map((device) => {
      const deviceSessions = monthSessions.filter(
        (session) => session.device_id === device.id
      );
      const completed = deviceSessions.filter(
        (session) => session.status === "completed"
      );
      const active = deviceSessions.filter(
        (session) => session.status === "active"
      );
      const totalTarget = completed.reduce(
        (sum, session) => sum + session.target_liter,
        0
      );
      const totalActual = completed.reduce(
        (sum, session) => sum + session.actual_liter,
        0
      );
      const sessionCount = completed.length;
      const avgActual = sessionCount > 0 ? totalActual / sessionCount : 0;
      const lastSession = deviceSessions[0] ?? null;

      return {
        deviceId: device.id,
        deviceName: device.name,
        ownerName: device.owner_name?.trim() || "-",
        sessionCount,
        activeCount: active.length,
        totalTarget,
        totalActual,
        avgActual,
        diffPercent: calcDiffPercent(totalActual, totalTarget),
        lastWatering: lastSession?.started_at ?? null,
        isOnline: isDeviceOnline(device.last_seen_at),
      };
    });
  }, [devices, monthSessions]);

  const usageTotals = useMemo(() => {
    const sessionCount = usageRows.reduce((sum, row) => sum + row.sessionCount, 0);
    const activeCount = usageRows.reduce((sum, row) => sum + row.activeCount, 0);
    const totalTarget = usageRows.reduce((sum, row) => sum + row.totalTarget, 0);
    const totalActual = usageRows.reduce((sum, row) => sum + row.totalActual, 0);
    return {
      sessionCount,
      activeCount,
      totalTarget,
      totalActual,
      avgActual: sessionCount > 0 ? totalActual / sessionCount : 0,
      diffPercent: calcDiffPercent(totalActual, totalTarget),
    };
  }, [usageRows]);

  if (loading) {
    return <TabSkeleton />;
  }

  if (error) {
    return <ErrorBox message={error} />;
  }

  return (
    <section
      className="rounded-xl border p-4 sm:p-5 space-y-4"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4" style={{ color: "var(--water)" }} />
            <h2 className="font-display text-lg font-bold">
              Pemakaian Air per Petak
            </h2>
          </div>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            Rekap otomatis dari sesi penyiraman (data IoT). Sesi aktif tidak
            dihitung sebagai selesai.
          </p>
        </div>
        <div className="w-full sm:w-auto">
          <label
            htmlFor="usage-month"
            className="block text-xs font-medium mb-1"
            style={{ color: "var(--text-muted)" }}
          >
            Periode Bulan
          </label>
          <input
            id="usage-month"
            type="month"
            value={usageMonth}
            onChange={(e) => setUsageMonth(e.target.value)}
            className="w-full sm:w-44 min-h-[44px] rounded-lg border px-3 py-2 text-sm"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          />
        </div>
      </div>

      {fetchError && (
        <div
          className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"
          style={{
            backgroundColor: "var(--danger-soft)",
            borderColor: "var(--danger)",
            color: "var(--danger)",
          }}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{fetchError}</span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Sesi Selesai" value={String(usageTotals.sessionCount)} />
        <StatTile
          label="Total Pemakaian"
          value={`${usageTotals.totalActual.toFixed(2)} L`}
          color="var(--water)"
        />
        <StatTile
          label="Total Target"
          value={`${usageTotals.totalTarget.toFixed(2)} L`}
        />
        <StatTile label="Selisih Total" value={usageTotals.diffPercent} />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead>
            <tr
              className="border-b text-xs uppercase"
              style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
            >
              <th className="py-2.5 pr-3">Petak</th>
              <th className="py-2.5 pr-3">Pengelola</th>
              <th className="py-2.5 pr-3">Sesi Selesai</th>
              <th className="py-2.5 pr-3">Target (L)</th>
              <th className="py-2.5 pr-3">Aktual (L)</th>
              <th className="py-2.5 pr-3">Rata-rata/Sesi</th>
              <th className="py-2.5 pr-3">Selisih</th>
              <th className="py-2.5 pr-3">Terakhir Siram</th>
              <th className="py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
            {usageRows.map((row) => (
              <tr key={row.deviceId}>
                <td className="py-2.5 pr-3">
                  <p className="font-semibold" style={{ color: "var(--text)" }}>
                    {row.deviceName}
                  </p>
                  <p
                    className="text-[11px]"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {row.deviceId}
                  </p>
                </td>
                <td className="py-2.5 pr-3">{row.ownerName}</td>
                <td className="py-2.5 pr-3 tabular-nums">
                  {row.sessionCount}
                  {row.activeCount > 0 && (
                    <span
                      className="ml-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold"
                      style={{
                        backgroundColor: "var(--water-soft)",
                        color: "var(--water)",
                      }}
                    >
                      {row.activeCount} aktif
                    </span>
                  )}
                </td>
                <td className="py-2.5 pr-3 tabular-nums">
                  {row.totalTarget.toFixed(2)}
                </td>
                <td
                  className="py-2.5 pr-3 tabular-nums font-semibold"
                  style={{ color: "var(--water)" }}
                >
                  {row.totalActual.toFixed(2)}
                </td>
                <td className="py-2.5 pr-3 tabular-nums">
                  {row.avgActual.toFixed(2)}
                </td>
                <td className="py-2.5 pr-3 tabular-nums">{row.diffPercent}</td>
                <td
                  className="py-2.5 pr-3 tabular-nums"
                  style={{ color: "var(--text-muted)" }}
                >
                  {formatWibDateTime(row.lastWatering)}
                </td>
                <td className="py-2.5">
                  <span
                    className="inline-block rounded-md border px-2 py-0.5 text-xs font-medium"
                    style={{
                      backgroundColor: row.isOnline
                        ? "var(--primary-soft)"
                        : "var(--bg-subtle)",
                      borderColor: row.isOnline
                        ? "var(--primary)"
                        : "var(--border)",
                      color: row.isOnline ? "var(--primary)" : "var(--text-muted)",
                    }}
                  >
                    {row.isOnline ? "ONLINE" : "OFFLINE"}
                  </span>
                </td>
              </tr>
            ))}
            {usageRows.length === 0 && (
              <tr>
                <td
                  colSpan={9}
                  className="py-4 text-sm"
                  style={{ color: "var(--text-muted)" }}
                >
                  Belum ada data petak.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr
              className="border-t font-semibold"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg-subtle)",
              }}
            >
              <td className="py-2.5 pr-3" colSpan={2}>
                Total ({usageMonth || "-"})
              </td>
              <td className="py-2.5 pr-3 tabular-nums">
                {usageTotals.sessionCount}
                {usageTotals.activeCount > 0 && (
                  <span
                    className="ml-1 text-[11px] font-normal"
                    style={{ color: "var(--text-muted)" }}
                  >
                    (+{usageTotals.activeCount} aktif)
                  </span>
                )}
              </td>
              <td className="py-2.5 pr-3 tabular-nums">
                {usageTotals.totalTarget.toFixed(2)}
              </td>
              <td
                className="py-2.5 pr-3 tabular-nums"
                style={{ color: "var(--water)" }}
              >
                {usageTotals.totalActual.toFixed(2)}
              </td>
              <td className="py-2.5 pr-3 tabular-nums">
                {usageTotals.avgActual.toFixed(2)}
              </td>
              <td className="py-2.5 pr-3 tabular-nums">
                {usageTotals.diffPercent}
              </td>
              <td className="py-2.5 pr-3" />
              <td className="py-2.5" />
            </tr>
          </tfoot>
        </table>
      </div>

      {fetching && (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Memuat data bulan {usageMonth}...
        </p>
      )}
    </section>
  );
}

function StatTile({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div
      className="rounded-lg border p-3"
      style={{
        borderColor: "var(--border)",
        backgroundColor: "var(--bg-subtle)",
      }}
    >
      <p
        className="text-[11px] font-medium"
        style={{ color: "var(--text-muted)" }}
      >
        {label}
      </p>
      <p
        className="mt-1 text-lg font-bold tabular-nums"
        style={{ color: color ?? "var(--text)" }}
      >
        {value}
      </p>
    </div>
  );
}
