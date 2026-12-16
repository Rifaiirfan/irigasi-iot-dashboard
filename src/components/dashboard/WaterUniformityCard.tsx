"use client";

import { useMemo } from "react";
import { Info } from "lucide-react";
import type { Device, Session, Alert } from "@/lib/types";
import { isDeviceOnline } from "@/lib/device";

interface WaterUniformityCardProps {
  devices: Device[];
  sessions: Session[];
  alerts: Alert[];
}

interface UniformityStats {
  status: "good" | "check" | "poor" | "incomplete";
  message: string;
  color: string;
  difference: number | null;
  bars: { id: string; label: string; ratio: number }[];
}

export function WaterUniformityCard({
  devices,
  sessions,
  alerts,
}: WaterUniformityCardProps) {
  const stats = useMemo<UniformityStats>(() => {
    const onlineDevices = devices.filter((d) =>
      isDeviceOnline(d.last_seen_at)
    );
    const offlineCount = devices.length - onlineDevices.length;

    if (onlineDevices.length === 0) {
      return {
        status: "incomplete",
        message: "Belum ada petak online",
        color: "#9ca3af",
        difference: null,
        bars: [],
      };
    }

    if (offlineCount > 0) {
      return {
        status: "incomplete",
        message: `Data belum lengkap (${offlineCount} petak offline)`,
        color: "#9ca3af",
        difference: null,
        bars: [],
      };
    }

    const rows = onlineDevices
      .map((device) => {
        const lastSession = sessions.find(
          (s) => s.device_id === device.id && s.status === "completed"
        );
        if (!lastSession || lastSession.target_liter <= 0) return null;
        return {
          id: device.id,
          label: device.name,
          target: lastSession.target_liter,
          actual: lastSession.actual_liter,
          ratio: lastSession.actual_liter / lastSession.target_liter,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    if (rows.length === 0) {
      return {
        status: "incomplete",
        message: "Belum ada sesi selesai",
        color: "#9ca3af",
        difference: null,
        bars: [],
      };
    }

    // Selisih pencapaian antar petak (rasio aktual/target), dalam persen.
    const spread =
      (Math.max(...rows.map((row) => row.ratio)) -
        Math.min(...rows.map((row) => row.ratio))) *
      100;

    let status: "good" | "check" | "poor";
    let message: string;
    let color: string;

    if (spread <= 10) {
      status = "good";
      message = "Merata";
      color = "#22c55e";
    } else if (spread <= 20) {
      status = "check";
      message = "Perlu dicek";
      color = "#eab308";
    } else {
      status = "poor";
      message = "Tidak merata";
      color = "#dc2626";
    }

    return {
      status,
      message,
      color,
      difference: spread,
      bars: rows.map((row) => ({
        id: row.id,
        label: row.label,
        ratio: row.ratio,
      })),
    };
  }, [devices, sessions]);

  const renderMiniBars = () => {
    if (stats.bars.length === 0) return null;

    return (
      <div className="mt-2 flex items-end gap-1.5">
        {stats.bars.map((bar) => (
          <div key={bar.id} className="flex flex-col items-center gap-0.5">
            <div
              className="w-2 rounded-t"
              style={{
                backgroundColor: "var(--water)",
                height: `${Math.max(4, Math.min(1.5, bar.ratio) * 24)}px`,
              }}
              title={`${Math.round(bar.ratio * 100)}% dari target`}
            />
            <span
              className="text-[10px]"
              style={{ color: "var(--text-muted)" }}
            >
              {bar.label}
            </span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      className="rounded-xl border p-4 sm:p-5"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex items-center justify-between">
        <h3 className="font-medium text-base flex items-center gap-2">
          Keseragaman Air
          <Info className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
        </h3>
        <span
          className="px-2 py-0.5 rounded-full text-xs font-medium"
          style={{
            backgroundColor:
              stats.status === "incomplete"
                ? "var(--bg-subtle)"
                : stats.color,
            color: stats.status === "incomplete" ? "var(--text-muted)" : "#FFFFFF",
          }}
        >
          {alerts.length > 0 ? `${alerts.length} alert` : `${devices.length} petak`}
        </span>
      </div>

      <p className="mt-2 text-sm" style={{ color: stats.color }}>
        {stats.message}
      </p>

      {renderMiniBars()}

      {/* Difference indicator */}
      {stats.difference !== null && stats.difference > 0 && (
        <div
          className="mt-3 pt-3 border-t flex items-center gap-1.5"
          style={{ borderColor: "var(--border)" }}
        >
          <Info
            className="h-4 w-4"
            style={{ color: "var(--text-muted)" }}
          />
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>
            Selisih antar petak: {stats.difference.toFixed(1)}%
          </span>
        </div>
      )}
    </div>
  );
}
