"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Droplets, AlertCircle, CheckCircle, X, Play, Settings } from "lucide-react";
import { formatWibClock } from "@/lib/format";
import { formatRelativeTime } from "@/lib/relative-time";
import type { Device, Session, Reading, Alert } from "@/lib/types";
import { isDeviceOnline } from "@/lib/device";

interface DeviceCardProps {
  device: Device;
  sessions: Session[];
  readings: Reading[];
  alerts: Alert[];
  onOpenValve: (targetLiter?: number) => void;
  onOpenValveWithPump: (targetLiter?: number) => void;
  onCloseValve: () => void;
  controlMode: "manual" | "auto";
}

export function DeviceCard({
  device,
  sessions,
  readings,
  alerts,
  onOpenValve,
  onOpenValveWithPump,
  onCloseValve,
  controlMode,
}: DeviceCardProps) {
  // Format device name: "petak1" -> "Petak 1", "Petak 2" -> "Petak 2"
  const formatDeviceName = (name: string): string => {
    return name
      .replace(/petak(\d+)/i, "Petak $1")
      .replace(/_/g, " ")
      .replace(/\b\w/g, l => l.toUpperCase());
  };

  const isOnline = isDeviceOnline(device.last_seen_at);
  const lastSession = sessions.find(
    (s) => s.device_id === device.id && s.status === "completed"
  );
  const hasAlert = alerts.some(
    (a) => a.device_id === device.id && !a.acknowledged
  );

  // Target default dari perangkat; pengguna bisa override sebelum membuka valve.
  const defaultTarget = String(
    device.base_target_liter ?? device.last_target_liter ?? 2
  );
  const [targetOverride, setTargetOverride] = useState<string | null>(null);
  const targetInput = targetOverride ?? defaultTarget;

  // Handle schedule indicator: badge "Menyiram (jadwal)"
  const isIrrigating = device.is_valve_open;
  const isScheduledIrrigating =
    isIrrigating && controlMode === "auto" && device.schedule_enabled;

  // Get last reading for flow rate
  const lastReading = readings.find((r) => r.device_id === device.id);
  const currentFlow = lastReading?.flow_lpm ?? 0;

  // Calculate deficit if session is ongoing from schedule
  const currentSession = sessions.find(
    (s) => s.device_id === device.id && s.status === "active"
  );
  const sessionProgress = currentSession?.actual_liter ?? 0;
  const sessionTarget = currentSession?.target_liter ?? 0;
  const progressPct =
    sessionTarget > 0
      ? Math.min(100, (sessionProgress / sessionTarget) * 100)
      : 0;

  // Get session duration
  const sessionDuration = currentSession?.started_at
    ? formatRelativeTime(currentSession.started_at).relative
    : "";

  const parsedTarget = Number(targetInput);
  const targetValid =
    Number.isFinite(parsedTarget) && parsedTarget > 0 && parsedTarget <= 10000;

  // Badge status with icon
  const getStatusBadge = () => {
    // Show pending command status first
    if (device.pending_command) {
      return (
        <div className="flex items-center gap-1.5">
          <AlertCircle className="h-4 w-4" style={{ color: "#f59e0b" }} />
          <span className="text-sm" style={{ color: "#f59e0b" }}>
            Menunggu ({device.pending_command === "open" ? "Buka" : "Stop"})
          </span>
        </div>
      );
    }
    if (!isOnline) {
      return (
        <div className="flex items-center gap-1.5">
          <X className="h-4 w-4" style={{ color: "#9ca3af" }} />
          <span className="text-sm" style={{ color: "#9ca3af" }}>
            Offline
          </span>
        </div>
      );
    }
    if (isScheduledIrrigating) {
      return (
        <div className="flex items-center gap-1.5">
          <Droplets className="h-4 w-4" style={{ color: "#2563eb" }} />
          <span className="text-sm" style={{ color: "#2563eb" }}>
            Menyiram (jadwal)
          </span>
        </div>
      );
    }
    if (isIrrigating) {
      return (
        <div className="flex items-center gap-1.5">
          <Droplets className="h-4 w-4" style={{ color: "#2563eb" }} />
          <span className="text-sm" style={{ color: "#2563eb" }}>
            Menyiram
          </span>
        </div>
      );
    }
    if (hasAlert) {
      return (
        <div className="flex items-center gap-1.5">
          <AlertCircle className="h-4 w-4" style={{ color: "#dc2626" }} />
          <span className="text-sm" style={{ color: "#dc2626" }}>
            Error
          </span>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-1.5">
        <CheckCircle className="h-4 w-4" style={{ color: "#22c55e" }} />
        <span className="text-sm" style={{ color: "#22c55e" }}>
          Online
        </span>
      </div>
    );
  };

  // Card content - Debit and Sesi terakhir
  const renderCardContent = () => {
    if (!isOnline) {
      return (
        <p className="text-xs" style={{ color: "#9ca3af" }}>
          Perangkat offline, valve tidak bisa dikontrol
        </p>
      );
    }

    if (isIrrigating) {
      // During irrigation - show progress
      if (isScheduledIrrigating) {
        return (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span style={{ color: "var(--text-muted)" }}>
                {sessionProgress.toFixed(2)} / {sessionTarget.toFixed(1)} L
              </span>
              <span style={{ color: "var(--text-muted)" }}>
                {sessionDuration}
              </span>
            </div>
            <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
              <div
                className="h-full rounded-full"
                style={{
                  backgroundColor: "var(--water)",
                  width: `${progressPct}%`,
                }}
              />
            </div>
          </div>
        );
      }
      // Manual irrigation
      return (
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: "var(--text-muted)" }}>
            {currentFlow.toFixed(1)} L/mnt
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {sessionDuration}
          </span>
        </div>
      );
    }

    // Not irrigating
    if (lastSession) {
      return (
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: "var(--text-muted)" }}>
            {(lastSession.actual_liter ?? 0).toFixed(2)} L dari target{" "}
            {(lastSession.target_liter ?? 0).toFixed(1)} L
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            {formatWibClock(lastSession.started_at)}
          </span>
        </div>
      );
    }

    return null;
  };

  return (
    <div
      className="rounded-xl border p-4 sm:p-5 flex flex-col gap-3"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0">
          <h3 className="font-medium text-base" title={device.id}>
            {formatDeviceName(device.name)}{" "}
            <span
              className="block text-xs"
              style={{ color: "var(--text-muted)" }}
            >
              {device.owner_name ?? "Petak"}
            </span>
          </h3>
        </div>
        {getStatusBadge()}
      </div>

      {/* Card content */}
      {renderCardContent()}

      {/* Target input saat valve tertutup & online */}
      {isOnline && !isIrrigating && (
        <div>
          <label
            htmlFor={`target-${device.id}`}
            className="block text-xs font-medium mb-1"
            style={{ color: "var(--text-muted)" }}
          >
            Target penyiraman (L)
          </label>
          <input
            id={`target-${device.id}`}
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0.1"
            max="10000"
            value={targetInput}
            onChange={(e) => setTargetOverride(e.target.value)}
            aria-invalid={!targetValid}
            className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
            style={{
              backgroundColor: "var(--bg-subtle)",
              borderColor: targetValid ? "var(--border)" : "var(--danger)",
              color: "var(--text)",
            }}
          />
        </div>
      )}

      {/* Buttons */}
      <div
        className="flex gap-2 pt-2 border-t mt-auto"
        style={{ borderColor: "var(--border)" }}
      >
        {!isOnline ? (
          <button
            type="button"
            disabled
            className="flex-1 min-h-[44px] px-3 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2"
            style={{ backgroundColor: "#9ca3af", color: "#FFFFFF" }}
          >
            Perangkat offline
          </button>
        ) : device.pending_command ? (
          // Jika ada perintah pending, tampilkan tombol yang tidak bisa diklik
          // Status akan ditunjukkan di badge "Menunggu..."
          <button
            type="button"
            disabled
            className="flex-1 min-h-[44px] px-3 rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ backgroundColor: "#9ca3af", color: "#FFFFFF" }}
          >
            <span className="text-xs">Menunggu perintah...</span>
          </button>
        ) : isIrrigating ? (
          <motion.button
            type="button"
            onClick={onCloseValve}
            whileTap={{ scale: 0.97 }}
            className="flex-1 min-h-[44px] px-3 rounded-lg font-medium transition-colors focus:outline-none focus:ring-2"
            style={{ backgroundColor: "#dc2626", color: "#FFFFFF" }}
          >
            <div className="flex items-center justify-center gap-2">
              <X className="h-4 w-4" />
              <span>Tutup Valve</span>
            </div>
          </motion.button>
        ) : (
          // Two buttons: Buka Valve & Buka Valve + Pompa
          <div className="flex-1 flex flex-col gap-2">
            <motion.button
              type="button"
              onClick={() => onOpenValve(targetValid ? parsedTarget : undefined)}
              disabled={!targetValid}
              whileTap={{ scale: 0.97 }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2"
              style={{ backgroundColor: "#22c55e", color: "#FFFFFF" }}
            >
              <Play className="h-4 w-4" />
              <span>Buka Valve</span>
            </motion.button>
            <motion.button
              type="button"
              onClick={() => onOpenValveWithPump(targetValid ? parsedTarget : undefined)}
              disabled={!targetValid}
              whileTap={{ scale: 0.97 }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2"
              style={{ backgroundColor: "#0ea5e9", color: "#FFFFFF" }}
            >
              <div className="flex items-center justify-center gap-1.5">
                <Droplets className="h-4 w-4" />
                <Settings className="h-4 w-4" />
              </div>
              <span>Buka Valve + Pompa</span>
            </motion.button>
          </div>
        )}
      </div>
    </div>
  );
}
