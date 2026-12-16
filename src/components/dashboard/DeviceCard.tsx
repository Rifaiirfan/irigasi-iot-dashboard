"use client";

import { Droplets, AlertCircle, CheckCircle, XCircle } from "lucide-react";
import { formatWibClock } from "@/lib/format";
import { formatRelativeTime } from "@/lib/relative-time";
import type { Device, Session, Reading, Alert } from "@/lib/types";
import { isDeviceOnline } from "@/lib/device";

interface DeviceCardProps {
  device: Device;
  sessions: Session[];
  readings: Reading[];
  alerts: Alert[];
  onOpenValve: () => void;
  onCloseValve: () => void;
  controlMode: "manual" | "auto";
}

export function DeviceCard({
  device,
  sessions,
  readings,
  alerts,
  onOpenValve,
  onCloseValve,
  controlMode,
}: DeviceCardProps) {
  const isOnline = isDeviceOnline(device.last_seen_at);
  const lastSession = sessions.find(s => s.device_id === device.id && s.status === "completed");
  const hasAlert = alerts.some(a => a.device_id === device.id && !a.acknowledged);

  // Handle schedule indicator: badge "Menyiram (jadwal)"
  const isIrrigating = device.is_valve_open;
  const isScheduledIrrigating = isIrrigating && controlMode === "auto" && device.schedule_enabled;

  // Get last reading for flow rate
  const lastReading = readings.find(r => r.device_id === device.id);
  const currentFlow = lastReading?.flow_lpm ?? 0;

  // Calculate deficit if session is ongoing from schedule
  const currentSession = sessions.find(s => s.device_id === device.id && s.status === "active");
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

  // Badge status with icon
  const getStatusBadge = () => {
    if (!isOnline) {
      return (
        <div className="flex items-center gap-1.5">
          <XCircle className="h-4 w-4" style={{ color: "#9ca3af" }} />
          <span className="text-sm" style={{ color: "#9ca3af" }}>Offline</span>
        </div>
      );
    }
    if (isScheduledIrrigating) {
      return (
        <div className="flex items-center gap-1.5">
          <Droplets className="h-4 w-4" style={{ color: "#2563eb" }} />
          <span className="text-sm" style={{ color: "#2563eb" }}>Menyiram (jadwal)</span>
        </div>
      );
    }
    if (isIrrigating) {
      return (
        <div className="flex items-center gap-1.5">
          <Droplets className="h-4 w-4" style={{ color: "#2563eb" }} />
          <span className="text-sm" style={{ color: "#2563eb" }}>Menyiram</span>
        </div>
      );
    }
    if (hasAlert) {
      return (
        <div className="flex items-center gap-1.5">
          <AlertCircle className="h-4 w-4" style={{ color: "#dc2626" }} />
          <span className="text-sm" style={{ color: "#dc2626" }}>Error</span>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-1.5">
        <CheckCircle className="h-4 w-4" style={{ color: "#22c55e" }} />
        <span className="text-sm" style={{ color: "#22c55e" }}>Online</span>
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

  // Button state
  const getButtonState = () => {
    if (!isOnline) {
      return { open: false, disabled: true, reason: "Perangkat offline" };
    }
    if (isIrrigating) {
      // Valve terbuka (manual maupun jadwal) selalu bisa ditutup.
      return { open: true, disabled: false, reason: "" };
    }
    return { open: false, disabled: false, reason: "" };
  };

  const buttonState = getButtonState();

  return (
    <div
      className="rounded-xl border p-4 sm:p-5 flex flex-col gap-3"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex-1">
          <h3 className="font-medium text-base">
            {device.name}
            <span
              className="block text-xs"
              style={{ color: "var(--text-muted)" }}
            >
              {device.owner_name ?? "Petak"} • {device.id}
            </span>
          </h3>
        </div>
        {getStatusBadge()}
      </div>

      {/* Card content */}
      {renderCardContent()}

      {/* Buttons */}
      <div className="flex gap-2 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
        {buttonState.open ? (
          <button
            type="button"
            onClick={onCloseValve}
            disabled={buttonState.disabled}
            className="flex-1 min-h-[44px] px-3 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2"
            style={{
              backgroundColor: buttonState.disabled ? "#9ca3af" : "#dc2626",
              color: "#FFFFFF",
            }}
          >
            {buttonState.reason || "Tutup Valve"}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenValve}
            disabled={buttonState.disabled}
            className="flex-1 min-h-[44px] px-3 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2"
            style={{
              backgroundColor: buttonState.disabled ? "#9ca3af" : "#22c55e",
              color: "#FFFFFF",
            }}
          >
            {buttonState.reason || "Buka Valve"}
          </button>
        )}
      </div>
    </div>
  );
}