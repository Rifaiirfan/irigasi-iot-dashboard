"use client";

import { useEffect, useState } from "react";
import {
  CalendarClock,
  Loader2,
  RefreshCw,
  Save,
  SkipForward,
  Sparkles,
} from "lucide-react";
import type { Device, IrrigationPlan, PlanPreview } from "@/lib/types";
import { formatScheduleDays, formatWibClock } from "@/lib/format";
import {
  ELIGIBILITY_LABEL,
  PLAN_STATUS_LABEL,
  SKIP_REASON_LABEL,
} from "@/lib/irrigation/labels";
import { validateExecutionConfig } from "@/lib/irrigation/parallel";

const DAY_OPTIONS = [
  { value: 1, label: "Sen" },
  { value: 2, label: "Sel" },
  { value: 3, label: "Rab" },
  { value: 4, label: "Kam" },
  { value: 5, label: "Jum" },
  { value: 6, label: "Sab" },
  { value: 7, label: "Min" },
] as const;

interface SchedulePanelProps {
  device: Device;
  plan: IrrigationPlan | null;
  today: string;
  saving: boolean;
  staggering: boolean;
  skipping: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<boolean>;
  onStagger: (minutes: number) => Promise<boolean>;
  onSkip: () => Promise<boolean>;
  showToast: (type: "ok" | "err", text: string) => void;
}

async function fetchPlanPreview(deviceId: string): Promise<PlanPreview> {
  const res = await fetch(
    `/api/plan/preview?deviceId=${encodeURIComponent(deviceId)}`,
    { cache: "no-store" }
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error || "Gagal memuat pratinjau plan.");
  }
  return json as PlanPreview;
}

/** Kosong = null, angka valid = number, selain itu undefined (tidak valid). */
function parseOptionalNumber(value: string): number | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label
      className="block text-[11px] font-medium mb-1"
      style={{ color: "var(--text-muted)" }}
    >
      {children}
    </label>
  );
}

const inputStyle = {
  backgroundColor: "var(--card)",
  borderColor: "var(--border)",
  color: "var(--text)",
};

export function SchedulePanel({
  device,
  plan,
  today,
  saving,
  staggering,
  skipping,
  onSave,
  onStagger,
  onSkip,
  showToast,
}: SchedulePanelProps) {
  const [enabled, setEnabled] = useState(device.schedule_enabled);
  const [time, setTime] = useState(device.schedule_time.slice(0, 5));
  const [days, setDays] = useState<number[]>(device.schedule_days);
  const [baseTarget, setBaseTarget] = useState(String(device.base_target_liter));
  const [staggerMinutes, setStaggerMinutes] = useState(
    String(device.stagger_minutes)
  );
  const [dailyLimit, setDailyLimit] = useState(
    device.daily_limit_liter != null ? String(device.daily_limit_liter) : ""
  );
  const [compensation, setCompensation] = useState(
    device.compensation_enabled
  );
  const [maxCompensation, setMaxCompensation] = useState(
    String(device.max_compensation_pct)
  );
  const [tolerance, setTolerance] = useState(
    String(device.missed_tolerance_minutes)
  );
  const [dosage, setDosage] = useState(
    device.dosage_liter_per_m2 != null ? String(device.dosage_liter_per_m2) : ""
  );
  const [area, setArea] = useState(
    device.area_m2 != null ? String(device.area_m2) : ""
  );
  const [plants, setPlants] = useState(
    device.plants_count != null ? String(device.plants_count) : ""
  );
  const [literPerPlant, setLiterPerPlant] = useState(
    device.liter_per_plant != null ? String(device.liter_per_plant) : ""
  );

  // Parallel mode fields
  const [executionMode, setExecutionMode] = useState<"berurutan" | "paralel">(
    device.execution_mode ?? "berurutan"
  );
  const [jedaBuka, setJedaBuka] = useState(
    String(device.staggered_open_delay_seconds ?? 2)
  );
  const [maxSolenoid, setMaxSolenoid] = useState(
    device.max_solenoid_open != null ? String(device.max_solenoid_open) : ""
  );
  const [timeoutPerPlant, setTimeoutPerPlant] = useState(
    String(device.timeout_per_plant_minutes ?? 240)
  );

  const [preview, setPreview] = useState<PlanPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setPreviewing(true);
      try {
        const data = await fetchPlanPreview(device.id);
        if (!cancelled) setPreview(data);
      } catch {
        // Pratinjau bersifat opsional; error ditampilkan saat tombol ditekan.
      } finally {
        if (!cancelled) setPreviewing(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [device.id]);

  async function handlePreview() {
    setPreviewing(true);
    try {
      setPreview(await fetchPlanPreview(device.id));
    } catch (error) {
      showToast(
        "err",
        error instanceof Error ? error.message : "Gagal memuat pratinjau plan."
      );
    } finally {
      setPreviewing(false);
    }
  }

  function toggleDay(day: number) {
    setDays((prev) =>
      prev.includes(day)
        ? prev.filter((value) => value !== day)
        : [...prev, day].sort((a, b) => a - b)
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      showToast("err", "Jam jadwal harus format HH:MM (WIB).");
      return;
    }
    if (days.length === 0) {
      showToast("err", "Pilih minimal satu hari jadwal.");
      return;
    }

    const base = Number(baseTarget);
    if (!Number.isFinite(base) || base <= 0) {
      showToast("err", "Target dasar harus lebih dari 0 liter.");
      return;
    }

    const stagger = Number(staggerMinutes);
    if (!Number.isInteger(stagger) || stagger < 0 || stagger > 1440) {
      showToast("err", "Jarak antar petak harus 0-1440 menit.");
      return;
    }

    const maxComp = Number(maxCompensation);
    if (!Number.isFinite(maxComp) || maxComp < 0 || maxComp > 100) {
      showToast("err", "Maksimum kompensasi harus 0-100%.");
      return;
    }

    const toleranceValue = Number(tolerance);
    if (
      !Number.isInteger(toleranceValue) ||
      toleranceValue < 0 ||
      toleranceValue > 1440
    ) {
      showToast("err", "Toleransi terlewat harus 0-1440 menit.");
      return;
    }

    const optional = {
      dailyLimitLiter: parseOptionalNumber(dailyLimit),
      dosageLiterPerM2: parseOptionalNumber(dosage),
      areaM2: parseOptionalNumber(area),
      plantsCount: parseOptionalNumber(plants),
      literPerPlant: parseOptionalNumber(literPerPlant),
    };

    if (Object.values(optional).some((value) => value === undefined)) {
      showToast("err", "Isian angka opsional tidak valid.");
      return;
    }

    // Validate parallel mode fields (validasi terpusat)
    const jedaBukaNum = Number(jedaBuka);
    const maxSolenoidNum = maxSolenoid.trim() ? Number(maxSolenoid) : null;
    const timeoutNum = Number(timeoutPerPlant);

    const execValidation = validateExecutionConfig({
      executionMode,
      staggeredOpenDelaySeconds: jedaBukaNum,
      maxSolenoidOpen: maxSolenoidNum,
      timeoutPerPlantMinutes: timeoutNum,
    });

    if (!execValidation.ok) {
      showToast("err", execValidation.error ?? "Konfigurasi mode tidak valid.");
      return;
    }

    const ok = await onSave({
      scheduleEnabled: enabled,
      scheduleTime: time,
      scheduleDays: days,
      baseTargetLiter: base,
      staggerMinutes: stagger,
      ...optional,
      compensationEnabled: compensation,
      maxCompensationPct: maxComp,
      missedToleranceMinutes: toleranceValue,
      executionMode: executionMode,
      staggeredOpenDelaySeconds: jedaBukaNum,
      maxSolenoidOpen: maxSolenoidNum,
      timeoutPerPlantMinutes: timeoutNum,
    });

    if (ok) void handlePreview();
  }

  async function handleStaggerClick() {
    const minutes = Number(staggerMinutes);
    if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
      showToast("err", "Jarak antar petak harus 0-1440 menit.");
      return;
    }
    if (
      !window.confirm(
        `Ratakan jam mulai SEMUA petak otomatis dengan jarak ${minutes} menit, mulai dari jam paling awal?`
      )
    ) {
      return;
    }
    const ok = await onStagger(minutes);
    if (ok) void handlePreview();
  }

  async function handleSkipClick() {
    if (
      !window.confirm(
        `Lewati sesi otomatis ${device.name} tanggal ${today}? Tindakan ini tidak menambah defisit.`
      )
    ) {
      return;
    }
    const ok = await onSkip();
    if (ok) void handlePreview();
  }

  const target = preview?.target;
  const canSkip =
    device.control_mode === "auto" &&
    device.schedule_enabled &&
    preview?.scheduledDay !== false &&
    plan?.status !== "completed" &&
    plan?.status !== "skipped";

  return (
    <section
      className="rounded-xl border p-4 sm:p-5 space-y-4"
      style={{
        backgroundColor: "var(--card)",
        borderColor: "var(--border)",
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <CalendarClock
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: "var(--water)" }}
          />
          <div>
            <h3 className="font-display text-base font-bold">
              Jadwal Otomatis
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              Target dihitung dari dosis/luas atau liter/tanaman, lalu
              dikompensasi dari sesi otomatis terakhir.
            </p>
          </div>
        </div>
        <span
          className="rounded-md border px-2 py-0.5 text-[11px] font-semibold"
          style={{
            borderColor: enabled ? "var(--teal)" : "var(--border)",
            backgroundColor: enabled ? "var(--teal-soft)" : "var(--bg-subtle)",
            color: enabled ? "var(--teal)" : "var(--text-muted)",
          }}
        >
          {enabled ? "JADWAL AKTIF" : "JADWAL NONAKTIF"}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Jam mulai (WIB)</FieldLabel>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
              style={inputStyle}
            />
          </div>
          <div>
            <FieldLabel>Target dasar (liter)</FieldLabel>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={baseTarget}
              onChange={(e) => setBaseTarget(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
              style={inputStyle}
            />
          </div>
        </div>

        <div>
          <FieldLabel>Hari jadwal</FieldLabel>
          <div className="flex flex-wrap gap-1.5">
            {DAY_OPTIONS.map((day) => {
              const active = days.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  onClick={() => toggleDay(day.value)}
                  aria-pressed={active}
                  className="min-h-[36px] min-w-[44px] rounded-lg border px-2 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: active
                      ? "var(--primary-soft)"
                      : "var(--card)",
                    borderColor: active ? "var(--primary)" : "var(--border)",
                    color: active ? "var(--primary)" : "var(--text-muted)",
                  }}
                >
                  {day.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setDays([1, 2, 3, 4, 5, 6, 7])}
              className="min-h-[36px] rounded-lg border px-2.5 text-xs font-medium cursor-pointer"
              style={{
                borderColor: "var(--border)",
                backgroundColor: "var(--bg-subtle)",
                color: "var(--text-muted)",
              }}
            >
              Semua
            </button>
          </div>
          <p className="mt-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
            {formatScheduleDays(days)} • berlaku mulai besok bila sesi hari ini
            sedang berjalan.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <FieldLabel>Batas harian (L, opsional)</FieldLabel>
            <input
              type="number"
              step="0.1"
              min="0.1"
              placeholder="Otomatis 2× target"
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
              style={inputStyle}
            />
          </div>
          <div>
            <FieldLabel>Jarak antar petak (menit)</FieldLabel>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="1"
                min="0"
                max="1440"
                value={staggerMinutes}
                onChange={(e) => setStaggerMinutes(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
                style={inputStyle}
              />
              <button
                type="button"
                onClick={handleStaggerClick}
                disabled={staggering}
                title="Ratakan jam mulai semua petak otomatis"
                className="min-h-[44px] shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                style={{
                  borderColor: "var(--water)",
                  backgroundColor: "var(--water-soft)",
                  color: "var(--water)",
                }}
              >
                {staggering ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                Ratakan
              </button>
            </div>
          </div>
          <div>
            <FieldLabel>Toleransi terlewat (menit)</FieldLabel>
            <input
              type="number"
              step="1"
              min="0"
              max="1440"
              value={tolerance}
              onChange={(e) => setTolerance(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border px-3 text-sm tabular-nums"
              style={inputStyle}
            />
          </div>
        </div>

        <details
          className="rounded-lg border px-3 py-2"
          style={{ borderColor: "var(--border)" }}
        >
          <summary
            className="cursor-pointer text-xs font-medium"
            style={{ color: "var(--text-muted)" }}
          >
            Dosis per luas / per tanaman (opsional, menggantikan target dasar)
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Dosis (L/m²)</FieldLabel>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  placeholder="-"
                  value={dosage}
                  onChange={(e) => setDosage(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border px-3 text-sm tabular-nums"
                  style={inputStyle}
                />
              </div>
              <div>
                <FieldLabel>Luas (m²)</FieldLabel>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="-"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border px-3 text-sm tabular-nums"
                  style={inputStyle}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <FieldLabel>Liter/tanaman</FieldLabel>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  placeholder="-"
                  value={literPerPlant}
                  onChange={(e) => setLiterPerPlant(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border px-3 text-sm tabular-nums"
                  style={inputStyle}
                />
              </div>
              <div>
                <FieldLabel>Jumlah tanaman</FieldLabel>
                <input
                  type="number"
                  step="1"
                  min="0"
                  placeholder="-"
                  value={plants}
                  onChange={(e) => setPlants(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border px-3 text-sm tabular-nums"
                  style={inputStyle}
                />
              </div>
            </div>
          </div>
        </details>

        <div className="flex flex-wrap items-start gap-4">
          <div className="flex items-center gap-2">
            <FieldLabel>Mode Eksekusi</FieldLabel>
            <select
              value={executionMode}
              onChange={(e) => setExecutionMode(e.target.value as "berurutan" | "paralel")}
              className="rounded-lg border px-3 py-1 text-sm focus:outline-none"
              style={inputStyle}
            >
              <option value="berurutan">Berurutan</option>
              <option value="paralel">Paralel</option>
            </select>
          </div>
          {executionMode === "paralel" && (
            <div className="flex items-center gap-2">
              <FieldLabel>Jeda buka antar solenoid (detik)</FieldLabel>
              <input
                type="number"
                step="1"
                min="0"
                max="300"
                value={jedaBuka}
                onChange={(e) => setJedaBuka(e.target.value)}
                className="w-16 min-h-[36px] rounded-lg border px-2 text-sm tabular-nums"
                style={inputStyle}
              />
            </div>
          )}
          {executionMode === "paralel" && (
            <div className="flex items-center gap-2">
              <FieldLabel>Maks solenoid bersamaan (opsional)</FieldLabel>
              <input
                type="number"
                step="1"
                min="1"
                max="1000"
                placeholder="-"
                value={maxSolenoid}
                onChange={(e) => setMaxSolenoid(e.target.value)}
                className="w-20 min-h-[36px] rounded-lg border px-2 text-sm tabular-nums"
                style={inputStyle}
              />
            </div>
          )}
          {executionMode === "paralel" && (
            <div className="flex items-center gap-2">
              <FieldLabel>Timeout per petak (menit)</FieldLabel>
              <input
                type="number"
                step="1"
                min="1"
                max="1440"
                value={timeoutPerPlant}
                onChange={(e) => setTimeoutPerPlant(e.target.value)}
                className="w-16 min-h-[36px] rounded-lg border px-2 text-sm tabular-nums"
                style={inputStyle}
              />
            </div>
          )}
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4"
            />
            Aktifkan jadwal otomatis
          </label>
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={compensation}
              onChange={(e) => setCompensation(e.target.checked)}
              className="h-4 w-4"
            />
            Kompensasi defisit
          </label>
          <div className="flex items-center gap-1.5">
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              Maks
            </span>
            <input
              type="number"
              step="1"
              min="0"
              max="100"
              value={maxCompensation}
              onChange={(e) => setMaxCompensation(e.target.value)}
              disabled={!compensation}
              className="w-16 min-h-[36px] rounded-lg border px-2 text-sm tabular-nums disabled:opacity-50"
              style={inputStyle}
            />
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              %
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 cursor-pointer"
            style={{
              backgroundColor: "var(--primary)",
              color: "var(--primary-fg)",
            }}
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Simpan Jadwal
          </button>
          {executionMode === "berurutan" && (
            <button
              type="button"
              onClick={handleStaggerClick}
              disabled={staggering}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-4 text-sm font-medium disabled:opacity-60 cursor-pointer"
              style={{
                borderColor: "var(--water)",
                backgroundColor: "var(--water-soft)",
                color: "var(--water)",
              }}
            >
              {staggering ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              Ratakan
            </button>
          )}
          <button
            type="button"
            onClick={handlePreview}
            disabled={previewing}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-4 text-sm font-medium disabled:opacity-60 cursor-pointer"
            style={{
              borderColor: "var(--border)",
              backgroundColor: "var(--bg-subtle)",
              color: "var(--text)",
            }}
          >
            <RefreshCw
              className={`h-4 w-4 ${previewing ? "animate-spin" : ""}`}
            />
            Pratinjau Target
          </button>
          <button
            type="button"
            onClick={handleSkipClick}
            disabled={skipping || !canSkip}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border px-4 text-sm font-medium disabled:opacity-50 cursor-pointer"
            style={{
              borderColor: "var(--amber)",
              backgroundColor: "var(--amber-soft)",
              color: "var(--amber)",
            }}
          >
            {skipping ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SkipForward className="h-4 w-4" />
            )}
            Lewati Sesi Hari Ini
          </button>
        </div>
      </form>

      <div
        className="rounded-lg border p-3 space-y-2"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "var(--bg-subtle)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold">Pratinjau plan {today}</p>
          <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            {preview?.scheduledTime ?? time} WIB •{" "}
            {preview?.scheduledDay === false ? "bukan hari jadwal" : "hari jadwal"}
          </span>
        </div>

        {target ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Base", value: `${target.baseLiter.toFixed(2)} L` },
              {
                label: "Defisit",
                value: `${target.deficitLiter > 0 ? "+" : ""}${target.deficitLiter.toFixed(2)} L`,
              },
              {
                label: "Kompensasi",
                value: `${target.compensationLiter > 0 ? "+" : ""}${target.compensationLiter.toFixed(2)} L`,
              },
              {
                label: "Target",
                value: `${target.targetLiter.toFixed(2)} L`,
                accent: true,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-md border px-2.5 py-2"
                style={{
                  borderColor: "var(--border)",
                  backgroundColor: "var(--card)",
                }}
              >
                <p
                  className="text-[10px]"
                  style={{ color: "var(--text-muted)" }}
                >
                  {item.label}
                </p>
                <p
                  className="text-sm font-bold tabular-nums"
                  style={{ color: item.accent ? "var(--water)" : "var(--text)" }}
                >
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {previewing ? "Menghitung pratinjau..." : "Pratinjau belum tersedia."}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span style={{ color: "var(--text-muted)" }}>
            Mode:{" "}
            {preview?.executionMode === "paralel"
              ? `Paralel (jeda ${preview.staggeredOpenDelaySeconds ?? 2} dtk${
                  preview.maxSolenoidOpen != null
                    ? `, maks ${preview.maxSolenoidOpen} solenoid`
                    : ""
                }, timeout ${preview.timeoutPerPlantMinutes ?? 240} mnt)`
              : "Berurutan"}
          </span>
          <span style={{ color: "var(--text-muted)" }}>
            Status:{" "}
            {preview
              ? ELIGIBILITY_LABEL[preview.eligibility.reason] ??
                preview.eligibility.reason
              : "-"}
            {target?.capped ? " • target dibatasi batas harian" : ""}
          </span>
          {plan && (
            <span style={{ color: "var(--text-muted)" }}>
              Plan: {PLAN_STATUS_LABEL[plan.status] ?? plan.status} v{plan.version}
              {plan.skip_reason
                ? ` • ${SKIP_REASON_LABEL[plan.skip_reason] ?? plan.skip_reason}`
                : ""}
              {" • "}
              {formatWibClock(plan.scheduled_at)} WIB
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
