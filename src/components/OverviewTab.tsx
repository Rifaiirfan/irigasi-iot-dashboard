"use client";

import { motion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  OctagonAlert,
  Play,
  Scale,
} from "lucide-react";
import type { Device } from "@/lib/types";
import { getDeviceStatus, isDeviceOnline } from "@/lib/device";
import {
  calcDiffPercent,
  formatEta,
  formatScheduleDays,
  formatTime,
} from "@/lib/format";
import { MOTION_DURATION, MOTION_EASE_OUT } from "@/lib/design-tokens";
import { AnimatedNumber } from "./ui/AnimatedNumber";
import { VolumeProgress } from "./ui/VolumeProgress";
import { CommandStepper, type CommandPhase } from "./ui/CommandStepper";

interface OverviewTabProps {
  devices: Device[];
  selectedDeviceId: string;
  targetInput: string;
  sending: boolean;
  trackedCmd: { deviceId: string; phase: CommandPhase } | null;
  mode: "manual" | "auto";
  onModeChange: (mode: "manual" | "auto") => void;
  onSelectDevice: (device: Device) => void;
  onTargetInputChange: (value: string) => void;
  onSubmitOpen: (e: React.FormEvent) => void;
  onStop: (deviceId: string) => void;
  prefersReduced: boolean;
  initialAnimatedRef: { current: boolean };
  schedulePanel?: React.ReactNode;
}

const TARGET_PRESETS = [1, 2, 5, 10];

function StatusPill({
  status,
}: {
  status: ReturnType<typeof getDeviceStatus>;
}) {
  const map = {
    irrigating: {
      label: "Menyiram",
      color: "var(--primary)",
      background: "var(--primary-soft)",
      border: "var(--primary)",
    },
    ready: {
      label: "Siap",
      color: "var(--text-muted)",
      background: "var(--bg-subtle)",
      border: "var(--border)",
    },
    offline: {
      label: "Offline",
      color: "var(--text-muted)",
      background: "var(--bg-subtle)",
      border: "var(--border)",
    },
  } as const;
  const tone = map[status];

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium"
      style={{
        color: tone.color,
        backgroundColor: tone.background,
        borderColor: tone.border,
      }}
    >
      <span
        className={`h-2 w-2 rounded-full ${
          status === "irrigating" ? "animate-online-dot" : ""
        }`}
        style={{ backgroundColor: tone.color }}
      />
      {tone.label}
    </span>
  );
}

export function OverviewTab({
  devices,
  selectedDeviceId,
  targetInput,
  sending,
  trackedCmd,
  mode,
  onModeChange,
  onSelectDevice,
  onTargetInputChange,
  onSubmitOpen,
  onStop,
  prefersReduced,
  initialAnimatedRef,
  schedulePanel,
}: OverviewTabProps) {
  const selectedDevice =
    devices.find((d) => d.id === selectedDeviceId) ?? devices[0];
  const otherDevices = selectedDevice
    ? devices.filter((d) => d.id !== selectedDevice.id)
    : devices;
  const otherActiveDevice = otherDevices.find(
    (d) => isDeviceOnline(d.last_seen_at) && d.is_valve_open
  );
  const openDevices = devices.filter(
    (d) => isDeviceOnline(d.last_seen_at) && d.is_valve_open
  );
  const offlineDevices = devices.filter((d) => !isDeviceOnline(d.last_seen_at));
  const flowAnomalies = devices.filter(
    (d) => isDeviceOnline(d.last_seen_at) && d.last_flow_lpm > 60
  );

  const attentionItems = [
    ...offlineDevices.map(
      (d) =>
        `${d.name} offline — terakhir terlihat ${formatTime(d.last_seen_at)}`
    ),
    ...flowAnomalies.map(
      (d) =>
        `${d.name} melaporkan debit tidak wajar (${d.last_flow_lpm.toFixed(
          1
        )} L/mnt)`
    ),
  ];

  const uniformityDevices = devices.filter((d) => d.last_target_liter > 0);
  const uniformityPct = uniformityDevices.reduce((max, d) => {
    const diff =
      (Math.abs(d.last_session_liter - d.last_target_liter) /
        d.last_target_liter) *
      100;
    return Math.max(max, diff);
  }, 0);
  const uniformityOver = uniformityPct > 10;

  const motionInitial = (offset: number) =>
    initialAnimatedRef.current || prefersReduced
      ? false
      : { opacity: 0, y: offset };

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
        Belum ada petak terdaftar. Tambahkan petak di menu{" "}
        <strong>Petak &amp; Pengelola</strong>.
      </div>
    );
  }

  const status = selectedDevice ? getDeviceStatus(selectedDevice) : "offline";
  const irrigating = status === "irrigating";
  const remainingLiter = selectedDevice
    ? Math.max(
        0,
        selectedDevice.last_target_liter - selectedDevice.last_session_liter
      )
    : 0;
  const etaMinutes =
    selectedDevice && selectedDevice.last_flow_lpm > 0
      ? remainingLiter / selectedDevice.last_flow_lpm
      : null;

  return (
    <div className="space-y-5">
      {/* Banner perhatian */}
      <section
        className="rounded-xl border p-3.5 sm:p-4"
        style={{
          backgroundColor:
            attentionItems.length > 0 ? "var(--amber-soft)" : "var(--primary-soft)",
          borderColor:
            attentionItems.length > 0 ? "var(--amber)" : "var(--primary)",
        }}
      >
        <div className="flex items-start gap-3">
          {attentionItems.length > 0 ? (
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0"
              style={{ color: "var(--amber)" }}
            />
          ) : (
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0"
              style={{ color: "var(--primary)" }}
            />
          )}
          <div className="min-w-0">
            <p
              className="text-sm font-semibold"
              style={{
                color:
                  attentionItems.length > 0
                    ? "var(--amber)"
                    : "var(--primary)",
              }}
            >
              {attentionItems.length > 0
                ? "Perlu perhatian"
                : "Semua petak normal"}
            </p>
            {attentionItems.length > 0 ? (
              <ul className="mt-1 space-y-0.5">
                {attentionItems.map((item) => (
                  <li
                    key={item}
                    className="text-xs sm:text-sm"
                    style={{ color: "var(--text)" }}
                  >
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <p
                className="mt-0.5 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                Semua perangkat online dan debit aliran wajar.
              </p>
            )}
          </div>
        </div>
      </section>

      {otherActiveDevice && (
        <button
          type="button"
          onClick={() => onSelectDevice(otherActiveDevice)}
          className="flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left text-sm"
          style={{
            backgroundColor: "var(--water-soft)",
            borderColor: "var(--water)",
            color: "var(--water)",
          }}
        >
          <span className="flex items-center gap-2">
            <Droplets className="h-4 w-4" />
            <span>
              <strong>{otherActiveDevice.name}</strong> sedang menyiram.
            </span>
          </span>
          <span className="font-semibold">Lihat</span>
        </button>
      )}

      {/* Kartu petak fokus */}
      {selectedDevice && (
        <motion.section
          initial={motionInitial(10)}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: MOTION_DURATION.transition,
            ease: MOTION_EASE_OUT,
          }}
          className="rounded-xl border p-4 sm:p-5 space-y-4"
          style={{
            backgroundColor: "var(--card)",
            borderColor: irrigating ? "var(--primary)" : "var(--border)",
          }}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{
                  color: irrigating ? "var(--primary)" : "var(--text-muted)",
                }}
              >
                {irrigating ? "Sedang Menyiram" : status === "ready" ? "Siap Menyiram" : "Petak"}
              </p>
              <h2 className="font-display text-xl font-bold mt-0.5">
                {selectedDevice.name}
              </h2>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                {selectedDevice.id}
                {selectedDevice.owner_name
                  ? ` • ${selectedDevice.owner_name}`
                  : ""}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <StatusPill status={status} />
            </div>
          </div>

          {/* Pemilih mode kontrol */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-muted)" }}
            >
              Mode kontrol
            </span>
            <div
              className="inline-flex rounded-lg border p-0.5"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg-subtle)",
              }}
            >
              {(
                [
                  { value: "manual", label: "Manual" },
                  { value: "auto", label: "Otomatis" },
                ] as const
              ).map((item) => {
                const active = mode === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => onModeChange(item.value)}
                    aria-pressed={active}
                    className="min-h-[32px] rounded-md px-3 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: active ? "var(--card)" : "transparent",
                      color: active ? "var(--text)" : "var(--text-muted)",
                      boxShadow: active
                        ? "0 1px 2px rgba(0,0,0,0.08)"
                        : "none",
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {status !== "offline" && mode === "auto" && (
            <div
              className="rounded-lg border p-3 text-xs"
              style={{
                backgroundColor: "var(--water-soft)",
                borderColor: "var(--water)",
                color: "var(--text)",
              }}
            >
              <p className="font-semibold" style={{ color: "var(--water)" }}>
                Mode otomatis
              </p>
              <p className="mt-0.5" style={{ color: "var(--text-muted)" }}>
                {selectedDevice.schedule_enabled
                  ? `Jadwal ${selectedDevice.schedule_time.slice(0, 5)} WIB (${formatScheduleDays(
                      selectedDevice.schedule_days
                    )}). Atur detail di panel Jadwal Otomatis di bawah.`
                  : "Jadwal belum diaktifkan. Nyalakan di panel Jadwal Otomatis di bawah; kontrol manual tetap bisa dipakai sebagai override."}
              </p>
            </div>
          )}

          {status === "offline" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div
                  className="rounded-lg border p-3"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border)",
                  }}
                >
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Debit aliran
                  </p>
                  <p className="font-display text-2xl font-bold mt-1">—</p>
                </div>
                <div
                  className="rounded-lg border p-3"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border)",
                  }}
                >
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Hasil sesi terakhir
                  </p>
                  <p className="font-display text-2xl font-bold mt-1 tabular-nums">
                    {selectedDevice.last_session_liter.toFixed(2)}{" "}
                    <span className="text-sm font-normal">L</span>
                  </p>
                </div>
              </div>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Terakhir terlihat: {formatTime(selectedDevice.last_seen_at)}.
                Perangkat harus online sebelum valve bisa dikontrol.
              </p>
            </div>
          ) : irrigating ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div
                  className="rounded-lg border p-3"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border)",
                  }}
                >
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Debit aliran
                  </p>
                  <p
                    className="font-display text-2xl sm:text-3xl font-bold mt-1 tabular-nums"
                    style={{ color: "var(--water)" }}
                  >
                    <AnimatedNumber value={selectedDevice.last_flow_lpm} />{" "}
                    <span className="text-sm font-normal">L/mnt</span>
                  </p>
                </div>
                <div
                  className="rounded-lg border p-3"
                  style={{
                    backgroundColor: "var(--bg-subtle)",
                    borderColor: "var(--border)",
                  }}
                >
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Terkirim sesi ini
                  </p>
                  <p className="font-display text-2xl sm:text-3xl font-bold mt-1 tabular-nums">
                    <AnimatedNumber
                      value={selectedDevice.last_session_liter}
                    />{" "}
                    <span className="text-sm font-normal">L</span>
                  </p>
                </div>
              </div>

              <VolumeProgress
                actual={selectedDevice.last_session_liter}
                target={selectedDevice.last_target_liter}
              />

              <div
                className="flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                <span>
                  Sisa{" "}
                  <strong
                    className="tabular-nums"
                    style={{ color: "var(--text)" }}
                  >
                    {remainingLiter.toFixed(2)} L
                  </strong>
                </span>
                <span>
                  Estimasi{" "}
                  <strong
                    className="tabular-nums"
                    style={{ color: "var(--text)" }}
                  >
                    {formatEta(etaMinutes)}
                  </strong>
                </span>
              </div>

              {trackedCmd && trackedCmd.deviceId === selectedDevice.id && (
                <CommandStepper
                  phase={trackedCmd.phase}
                  deviceId={trackedCmd.deviceId}
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Pembaruan terakhir: {formatTime(selectedDevice.last_seen_at)}
                </span>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => onStop(selectedDevice.id)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: "var(--danger)",
                    color: "var(--danger-fg)",
                  }}
                >
                  <OctagonAlert className="h-4 w-4" />
                  Stop
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                className="rounded-lg border p-3"
                style={{
                  backgroundColor: "var(--bg-subtle)",
                  borderColor: "var(--border)",
                }}
              >
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Hasil sesi terakhir
                </p>
                <p className="mt-1 font-display text-lg font-bold tabular-nums">
                  {selectedDevice.last_session_liter.toFixed(2)} /{" "}
                  {selectedDevice.last_target_liter.toFixed(2)} L
                  <span
                    className="ml-2 text-xs font-semibold"
                    style={{ color: "var(--water)" }}
                  >
                    {calcDiffPercent(
                      selectedDevice.last_session_liter,
                      selectedDevice.last_target_liter
                    )}
                  </span>
                </p>
              </div>

              <form onSubmit={onSubmitOpen} className="space-y-2">
                <label
                  htmlFor="target-liter"
                  className="block text-xs font-medium"
                  style={{ color: "var(--text-muted)" }}
                >
                  Target penyiraman
                </label>
                <div className="flex flex-wrap gap-2">
                  {TARGET_PRESETS.map((preset) => {
                    const active = Number(targetInput) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onTargetInputChange(String(preset))}
                        className="min-h-[36px] rounded-lg border px-3 text-sm font-semibold tabular-nums cursor-pointer"
                        style={{
                          backgroundColor: active
                            ? "var(--primary-soft)"
                            : "var(--card)",
                          borderColor: active
                            ? "var(--primary)"
                            : "var(--border)",
                          color: active
                            ? "var(--primary)"
                            : "var(--text)",
                        }}
                      >
                        {preset} L
                      </button>
                    );
                  })}
                  <div className="relative flex-1 min-w-[110px]">
                    <input
                      id="target-liter"
                      type="number"
                      step="0.1"
                      min="0.1"
                      max="10000"
                      value={targetInput}
                      onChange={(e) => onTargetInputChange(e.target.value)}
                      className="w-full min-h-[36px] rounded-lg border px-3 pr-8 text-sm tabular-nums"
                      style={{
                        backgroundColor: "var(--card)",
                        borderColor: "var(--border)",
                        color: "var(--text)",
                      }}
                    />
                    <span
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      L
                    </span>
                  </div>
                </div>

                {trackedCmd && trackedCmd.deviceId === selectedDevice.id && (
                  <CommandStepper
                    phase={trackedCmd.phase}
                    deviceId={trackedCmd.deviceId}
                  />
                )}

                <button
                  type="submit"
                  disabled={sending}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 cursor-pointer"
                  style={{
                    backgroundColor: "var(--primary)",
                    color: "var(--primary-fg)",
                  }}
                >
                  {sending ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  {sending
                    ? "Mengirim..."
                    : mode === "auto"
                    ? "Buka Manual (Override)"
                    : "Buka Valve"}
                </button>
              </form>

              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Pembaruan terakhir: {formatTime(selectedDevice.last_seen_at)}
              </p>
            </div>
          )}
        </motion.section>
      )}

      {schedulePanel}

      {/* Pemerataan air */}
      {uniformityDevices.length > 0 && (
        <motion.section
          initial={motionInitial(8)}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: MOTION_DURATION.transition,
            ease: MOTION_EASE_OUT,
          }}
          className="rounded-xl border p-4 sm:p-5"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--border)",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Scale className="h-4 w-4" style={{ color: "var(--water)" }} />
              <h3 className="font-display text-base font-bold">
                Keseragaman Air
              </h3>
            </div>
            <span
              className="rounded-md border px-2 py-0.5 text-[11px] font-medium"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg-subtle)",
                color: "var(--text-muted)",
              }}
            >
              Prototipe
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Selisih sesi terakhir vs target
              </p>
              <p
                className="font-display text-2xl font-bold tabular-nums"
                style={{
                  color: uniformityOver ? "var(--danger)" : "var(--primary)",
                }}
              >
                {uniformityPct.toFixed(1)}%
              </p>
            </div>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {uniformityDevices.length} petak • target seragam per petak
            </p>
          </div>

          <div
            className="mt-3 h-2 overflow-hidden rounded-full"
            style={{ backgroundColor: "var(--bg-subtle)" }}
          >
            <div
              className="h-full rounded-full transition-[width]"
              style={{
                width: `${Math.min(100, uniformityPct)}%`,
                backgroundColor: uniformityOver
                  ? "var(--danger)"
                  : "var(--primary)",
              }}
            />
          </div>
          <p className="mt-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
            Dihitung per petak, belum per m². Merah jika selisih &gt; 10%.
          </p>
        </motion.section>
      )}

      {/* Petak lainnya */}
      {otherDevices.length > 0 && (
        <section className="space-y-2.5">
          <h3
            className="text-xs font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-muted)" }}
          >
            Petak Lainnya
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {otherDevices.map((d) => {
              const deviceStatus = getDeviceStatus(d);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onSelectDevice(d)}
                  className="text-left rounded-xl border p-3.5 space-y-2.5 cursor-pointer"
                  style={{
                    backgroundColor: "var(--card)",
                    borderColor:
                      d.id === selectedDeviceId
                        ? "var(--primary)"
                        : "var(--border)",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display font-bold text-sm">{d.name}</p>
                      <p
                        className="text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        {d.owner_name || d.id}
                      </p>
                    </div>
                    <StatusPill status={deviceStatus} />
                  </div>

                  {deviceStatus === "offline" ? (
                    <div
                      className="flex items-center justify-between text-xs tabular-nums"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span>Debit —</span>
                      <span>{formatTime(d.last_seen_at)}</span>
                    </div>
                  ) : deviceStatus === "irrigating" ? (
                    <>
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span style={{ color: "var(--water)" }}>
                          {d.last_flow_lpm.toFixed(2)} L/mnt
                        </span>
                        <span>
                          {d.last_session_liter.toFixed(2)} /{" "}
                          {d.last_target_liter.toFixed(2)} L
                        </span>
                      </div>
                      <VolumeProgress
                        actual={d.last_session_liter}
                        target={d.last_target_liter}
                      />
                    </>
                  ) : (
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span style={{ color: "var(--text-muted)" }}>
                        Terakhir
                      </span>
                      <span>
                        {d.last_session_liter.toFixed(2)} /{" "}
                        {d.last_target_liter.toFixed(2)} L
                      </span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Stop semua */}
      <section
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        style={{
          backgroundColor: "var(--card)",
          borderColor: "var(--border)",
        }}
      >
        <div>
          <p className="text-sm font-semibold">Kontrol darurat</p>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {openDevices.length > 0
              ? `${openDevices.length} valve terbuka`
              : "Tidak ada valve terbuka"}
          </p>
        </div>
        <button
          type="button"
          disabled={sending || openDevices.length === 0}
          onClick={() => openDevices.forEach((d) => onStop(d.id))}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold active:scale-[0.98] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          style={{
            backgroundColor: "var(--danger)",
            color: "var(--danger-fg)",
          }}
        >
          <OctagonAlert className="h-4 w-4" />
          Stop Semua
        </button>
      </section>
    </div>
  );
}
