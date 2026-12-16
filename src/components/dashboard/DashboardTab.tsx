"use client";

import { useMemo } from "react";
import { Droplets, AlertCircle, CheckCircle } from "lucide-react";
import { useDashboard } from "./DashboardContext";
import { DeviceCard } from "./DeviceCard";
import { WaterUniformityCard } from "./WaterUniformityCard";
import { DashboardHeader } from "./DashboardHeader";
import { isDeviceOnline } from "@/lib/device";

export function DashboardTab() {
  const {
    devices,
    sessions,
    readings,
    alerts,
    loading,
    error,
    commandError,
    notice,
    clearCommandError,
    clearNotice,
    sendCommand,
    sending,
  } = useDashboard();

  // Jumlah petak yang sedang disiram oleh jadwal
  const scheduleRunning = devices.filter(
    (d) => d.schedule_enabled && d.is_valve_open
  ).length;

  // Urutan kartu: Error/Menyiram → Online → Offline
  const orderedDevices = useMemo(() => {
    const errorOrIrrigating: typeof devices = [];
    const onlineDevices: typeof devices = [];
    const offlineDevices: typeof devices = [];

    for (const device of devices) {
      const online = isDeviceOnline(device.last_seen_at);
      const hasActiveAlert = alerts.some((a) => a.device_id === device.id);

      if (!online) {
        offlineDevices.push(device);
      } else if (hasActiveAlert || device.is_valve_open) {
        errorOrIrrigating.push(device);
      } else {
        onlineDevices.push(device);
      }
    }

    return [...errorOrIrrigating, ...onlineDevices, ...offlineDevices];
  }, [devices, alerts]);

  const anyValveOpen = devices.some((d) => d.is_valve_open);
  const offlineCount = devices.filter(
    (d) => !isDeviceOnline(d.last_seen_at)
  ).length;

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div
        className="rounded-xl border p-4 sm:p-5"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-3">
          <AlertCircle className="h-5 w-5" style={{ color: "var(--amber)" }} />
          <p>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header with Stop All button */}
      <DashboardHeader
        deviceCount={devices.length}
        offlineCount={offlineCount}
        totalTarget={devices.reduce(
          (sum, d) => sum + (d.base_target_liter || d.last_target_liter || 0),
          0
        )}
        anyValveOpen={anyValveOpen}
        scheduleRunning={scheduleRunning}
        sending={sending}
        onStopAll={async () => {
          for (const device of devices) {
            if (device.is_valve_open) {
              await sendCommand(device.id, "stop");
            }
          }
        }}
      />

      {/* Water Uniformity Card */}
      <WaterUniformityCard
        devices={devices}
        sessions={sessions}
        alerts={alerts}
      />

      {/* Perintah gagal (tidak menutupi dashboard) */}
      {commandError && (
        <div
          className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{
            backgroundColor: "var(--amber-soft)",
            borderColor: "var(--amber)",
            color: "var(--amber)",
          }}
          role="alert"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {commandError}
          </span>
          <button
            type="button"
            onClick={clearCommandError}
            className="btn btn-ghost rounded-md px-3 min-h-[36px] text-sm font-medium underline focus:outline-none"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Perintah berhasil dikirim */}
      {notice && !commandError && (
        <div
          className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
          style={{
            backgroundColor: "var(--primary-soft)",
            borderColor: "var(--primary)",
            color: "var(--primary)",
          }}
          role="status"
        >
          <span className="flex items-center gap-2">
            <CheckCircle className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={clearNotice}
            className="btn btn-ghost rounded-md px-3 min-h-[36px] text-sm font-medium underline focus:outline-none"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Device Grid */}
      {orderedDevices.length === 0 ? (
        <EmptyStateDevices />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {orderedDevices.map((device) => (
            <DeviceCard
              key={device.id}
              device={device}
              sessions={sessions}
              readings={readings}
              alerts={alerts}
              onOpenValve={(targetLiter) =>
                sendCommand(device.id, "open", targetLiter)
              }
              onOpenValveWithPump={(targetLiter) =>
                sendCommand(device.id, "open_with_pump", targetLiter)
              }
              onCloseValve={() => sendCommand(device.id, "stop")}
              controlMode={device.control_mode}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div
        className="rounded-xl border p-4"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div className="h-6 bg-gray-200 dark:bg-gray-700 rounded w-1/3 animate-pulse" />
      </div>
      <div
        className="rounded-xl border p-4"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
      >
        <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/2 animate-pulse mb-3" />
        <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4 animate-pulse" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className="rounded-xl border p-4"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--border)",
            }}
          >
            <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 animate-pulse mb-2" />
            <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4 animate-pulse mb-2" />
            <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-1/2 animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyStateDevices() {
  return (
    <div
      className="rounded-xl border text-center py-8"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--border)" }}
    >
      <Droplets
        className="h-8 w-8 mx-auto"
        style={{ color: "var(--text-muted)" }}
      />
      <p className="mt-2 text-sm" style={{ color: "var(--text-muted)" }}>
        Belum ada petak terdaftar
      </p>
    </div>
  );
}
