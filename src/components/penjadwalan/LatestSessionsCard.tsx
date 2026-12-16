"use client";

import { useMemo } from "react";
import { CheckCircle, AlertCircle, Pause } from "lucide-react";
import type { Device, Session } from "@/lib/types";

interface LatestSessionsCardProps {
  devices: Device[];
  sessions: Session[];
}

const STOP_REASONS: Record<string, string> = {
  TARGET_TERCAPAI: "Target tercapai",
  TIDAK_ADA_ALIRAN: "Macet (tidak ada aliran)",
  BATAS_WAKTU_MAKSIMUM: "Timeout",
  PERINTAH_SERVER: "Dihentikan manual",
  MANUAL_HARI_ITU: "Sesi hari ini dinonaktifkan",
  offline: "Perangkat offline",
};

export function LatestSessionsCard({
  devices,
  sessions,
}: LatestSessionsCardProps) {
  const stats = useMemo(() => {
    return devices
      .map((device) => {
        const lastSession = sessions.find(
          (session) => session.device_id === device.id
        );
        if (!lastSession) return null;

        const reason =
          STOP_REASONS[lastSession.stop_reason ?? lastSession.status] ??
          lastSession.stop_reason ??
          "-";

        return {
          deviceId: device.id,
          deviceName: device.name,
          startedAt: lastSession.started_at,
          endedAt: lastSession.ended_at,
          target: lastSession.target_liter,
          actual: lastSession.actual_liter,
          duration: lastSession.ended_at
            ? formatDateDiff(
                new Date(lastSession.started_at),
                new Date(lastSession.ended_at)
              )
            : "Sedang berjalan",
          reason,
          status: lastSession.status,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .slice(0, 5);
  }, [devices, sessions]);

  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-medium text-base">Riwayat Sesi Terakhir</h3>
      </div>

      <div className="space-y-3">
        {stats.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Belum ada sesi
          </p>
        ) : (
          stats.map((row) => (
            <div
              key={row.deviceId}
              className="p-3 rounded-lg border"
              style={{ borderColor: "var(--border)" }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {getStatusIcon(row.status)}
                  <span className="font-medium">{row.deviceName}</span>
                </div>
                <span
                  className="text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  {row.duration}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between text-xs">
                <span style={{ color: "var(--text-muted)" }}>
                  {row.actual.toFixed(2)} L dari target {row.target.toFixed(2)} L
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  {row.endedAt
                    ? new Date(row.endedAt).toLocaleTimeString("id-ID", {
                        timeZone: "Asia/Jakarta",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "-"}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-1.5">
                <span
                  className="text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  Alasan:
                </span>
                <span className="text-xs">{row.reason}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function formatDateDiff(start: Date, end: Date): string {
  const diffMs = end.getTime() - start.getTime();
  const mins = Math.floor(diffMs / 60_000);
  const hours = Math.floor(mins / 60);
  const minsRem = mins % 60;

  if (hours < 1) return `${minsRem} menit`;
  return `${hours}j ${minsRem}m`;
}

function getStatusIcon(status: Session["status"]) {
  if (status === "completed")
    return <CheckCircle className="h-4 w-4" style={{ color: "#22c55e" }} />;
  if (status === "active")
    return <Pause className="h-4 w-4" style={{ color: "#eab308" }} />;
  return <AlertCircle className="h-4 w-4" style={{ color: "#9ca3af" }} />;
}
