"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, History } from "lucide-react";
import { useDashboard } from "./DashboardContext";
import { HistoryChart } from "../HistoryChart";
import { formatWibDateTime, formatWibClock } from "@/lib/format";
import type { Reading, Session } from "@/lib/types";

const STOP_REASONS: Record<string, string> = {
  TARGET_TERCAPAI: "Target tercapai",
  TIDAK_ADA_ALIRAN: "Macet (tidak ada aliran)",
  BATAS_WAKTU_MAKSIMUM: "Timeout",
  PERINTAH_SERVER: "Dihentikan manual",
  MANUAL_HARI_ITU: "Sesi hari ini dinonaktifkan",
};

const STATUS_LABEL: Record<string, string> = {
  active: "Berjalan",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export function HistoryTab() {
  const { devices, loading, error } = useDashboard();
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [readings, setReadings] = useState<Reading[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const activeDeviceId = useMemo(() => {
    if (selectedDeviceId && devices.some((d) => d.id === selectedDeviceId)) {
      return selectedDeviceId;
    }
    return devices[0]?.id ?? "";
  }, [devices, selectedDeviceId]);

  useEffect(() => {
    if (!activeDeviceId) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setFetching(true);
      setFetchError(null);
    });

    const load = async () => {
      try {
        const [readingsRes, sessionsRes] = await Promise.all([
          fetch(
            `/api/readings?deviceId=${encodeURIComponent(
              activeDeviceId
            )}&limit=60`,
            { cache: "no-store" }
          ),
          fetch(
            `/api/sessions?deviceId=${encodeURIComponent(
              activeDeviceId
            )}&limit=50`,
            { cache: "no-store" }
          ),
        ]);

        if (!readingsRes.ok || !sessionsRes.ok) {
          if (!cancelled) setFetchError("Gagal memuat riwayat dari server.");
          return;
        }

        const readingsJson = (await readingsRes.json()) as {
          readings?: Reading[];
        };
        const sessionsJson = (await sessionsRes.json()) as {
          sessions?: Session[];
        };

        if (cancelled) return;
        setReadings(readingsJson.readings ?? []);
        setSessions(sessionsJson.sessions ?? []);
      } catch {
        if (!cancelled) setFetchError("Koneksi gagal saat memuat riwayat.");
      } finally {
        if (!cancelled) setFetching(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [activeDeviceId]);

  if (loading) {
    return <TabSkeleton />;
  }

  if (error) {
    return <ErrorBox message={error} />;
  }

  if (devices.length === 0) {
    return (
      <div
        className="rounded-xl border border-dashed p-8 text-center text-sm"
        style={{
          backgroundColor: "var(--card)",
          borderColor: "var(--border)",
          color: "var(--text-muted)",
        }}
      >
        Belum ada petak terdaftar.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section
        className="rounded-xl border p-4 sm:p-5 space-y-4"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-2">
          <History className="h-4 w-4" style={{ color: "var(--water)" }} />
          <h2 className="font-display text-lg font-bold">Riwayat Sesi</h2>
        </div>

        <div>
          <p
            className="text-xs font-medium mb-1.5"
            style={{ color: "var(--text-muted)" }}
          >
            Pilih petak
          </p>
          <div className="flex flex-wrap gap-2">
            {devices.map((device) => {
              const active = device.id === activeDeviceId;
              return (
                <button
                  key={device.id}
                  type="button"
                  onClick={() => setSelectedDeviceId(device.id)}
                  aria-pressed={active}
                  className="min-h-[44px] rounded-lg border px-3 text-sm font-medium transition-colors focus:outline-none focus:ring-2"
                  style={{
                    backgroundColor: active
                      ? "var(--primary-soft)"
                      : "var(--bg-subtle)",
                    borderColor: active ? "var(--primary)" : "var(--border)",
                    color: active ? "var(--primary)" : "var(--text)",
                  }}
                >
                  {device.name}
                </button>
              );
            })}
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

        {fetching ? (
          <div
            className="flex h-48 items-center justify-center rounded-lg border text-sm"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--bg-subtle)",
              color: "var(--text-muted)",
            }}
          >
            Memuat grafik...
          </div>
        ) : (
          <HistoryChart readings={readings} selectedDeviceId={activeDeviceId} />
        )}
      </section>

      <section
        className="rounded-xl border p-4 sm:p-5 space-y-3"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <h3 className="font-medium text-base">Daftar Sesi Terakhir</h3>

        {sessions.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Belum ada sesi untuk petak ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr
                  className="border-b text-xs uppercase"
                  style={{
                    borderColor: "var(--border)",
                    color: "var(--text-muted)",
                  }}
                >
                  <th className="py-2 pr-3">Mulai (WIB)</th>
                  <th className="py-2 pr-3">Selesai (WIB)</th>
                  <th className="py-2 pr-3">Target (L)</th>
                  <th className="py-2 pr-3">Aktual (L)</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Alasan</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
                {sessions.map((session) => (
                  <tr key={session.id}>
                    <td className="py-2 pr-3 tabular-nums whitespace-nowrap">
                      {formatWibDateTime(session.started_at)}
                    </td>
                    <td className="py-2 pr-3 tabular-nums whitespace-nowrap">
                      {session.ended_at
                        ? formatWibClock(session.ended_at)
                        : "-"}
                    </td>
                    <td className="py-2 pr-3 tabular-nums">
                      {session.target_liter.toFixed(2)}
                    </td>
                    <td
                      className="py-2 pr-3 tabular-nums font-semibold"
                      style={{ color: "var(--water)" }}
                    >
                      {session.actual_liter.toFixed(2)}
                    </td>
                    <td className="py-2 pr-3">
                      <span
                        className="inline-block rounded px-2 py-0.5 text-xs font-medium"
                        style={{
                          backgroundColor:
                            session.status === "completed"
                              ? "var(--teal-soft, var(--primary-soft))"
                              : "var(--amber-soft)",
                          color:
                            session.status === "completed"
                              ? "var(--primary)"
                              : "var(--amber)",
                        }}
                      >
                        {STATUS_LABEL[session.status] ?? session.status}
                      </span>
                    </td>
                    <td
                      className="py-2 text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {session.stop_reason
                        ? STOP_REASONS[session.stop_reason] ??
                          session.stop_reason
                        : "-"}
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

export function TabSkeleton() {
  return (
    <div className="space-y-5">
      {[...Array(3)].map((_, i) => (
        <div
          key={i}
          className="rounded-xl border p-4 sm:p-5"
          style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
        >
          <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 animate-pulse mb-2" />
          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4 animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center gap-3">
        <AlertCircle className="h-5 w-5" style={{ color: "var(--amber)" }} />
        <p>{message}</p>
      </div>
    </div>
  );
}
