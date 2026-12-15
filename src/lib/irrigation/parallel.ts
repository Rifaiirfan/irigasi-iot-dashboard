/**
 * Utilitas mode eksekusi paralel (murni, tanpa I/O agar mudah diuji).
 *
 * Aturan:
 *  - Device lama tanpa kolom baru dianggap `berurutan` (kompatibel mundur).
 *  - Mode paralel membuka solenoid berurutan dengan jeda `staggeredOpenDelaySeconds`,
 *    lalu menutup tiap solenoid secara individual saat target petak tercapai.
 *  - `maxSolenoidOpen` membatasi jumlah solenoid terbuka bersamaan (null = tanpa batas).
 *  - Tiap petak punya timeout sendiri (`timeoutPerPlantMinutes`).
 */

import type { Device, ExecutionMode } from "@/lib/types";

export const DEFAULT_EXECUTION_MODE: ExecutionMode = "berurutan";
export const DEFAULT_STAGGERED_OPEN_DELAY_SECONDS = 2;
export const DEFAULT_TIMEOUT_PER_PLANT_MINUTES = 240;

export const EXECUTION_MODE_VALUES: readonly ExecutionMode[] = [
  "berurutan",
  "paralel",
] as const;

export interface ExecutionConfig {
  executionMode: ExecutionMode;
  staggeredOpenDelaySeconds: number;
  maxSolenoidOpen: number | null;
  timeoutPerPlantMinutes: number;
}

export type ExecutionConfigInput = Partial<{
  execution_mode: string | null;
  staggered_open_delay_seconds: number | null;
  max_solenoid_open: number | null;
  timeout_per_plant_minutes: number | null;
}>;

/** Apakah string adalah mode eksekusi yang dikenal. */
export function isExecutionMode(value: unknown): value is ExecutionMode {
  return value === "berurutan" || value === "paralel";
}

/**
 * Ambil konfigurasi eksekusi dari baris device dengan fallback aman.
 * Dipakai agar device lama (kolom null/tidak ada) tetap berjalan `berurutan`.
 */
export function resolveExecutionConfig(
  device: Pick<
    Device,
    | "execution_mode"
    | "staggered_open_delay_seconds"
    | "max_solenoid_open"
    | "timeout_per_plant_minutes"
  >
): ExecutionConfig {
  const mode = isExecutionMode(device.execution_mode)
    ? device.execution_mode
    : DEFAULT_EXECUTION_MODE;

  const delay =
    typeof device.staggered_open_delay_seconds === "number" &&
    Number.isFinite(device.staggered_open_delay_seconds) &&
    device.staggered_open_delay_seconds >= 0
      ? Math.round(device.staggered_open_delay_seconds)
      : DEFAULT_STAGGERED_OPEN_DELAY_SECONDS;

  const maxOpen =
    typeof device.max_solenoid_open === "number" &&
    Number.isFinite(device.max_solenoid_open) &&
    device.max_solenoid_open >= 1
      ? Math.round(device.max_solenoid_open)
      : null;

  const timeout =
    typeof device.timeout_per_plant_minutes === "number" &&
    Number.isFinite(device.timeout_per_plant_minutes) &&
    device.timeout_per_plant_minutes >= 1
      ? Math.round(device.timeout_per_plant_minutes)
      : DEFAULT_TIMEOUT_PER_PLANT_MINUTES;

  return {
    executionMode: mode,
    staggeredOpenDelaySeconds: delay,
    maxSolenoidOpen: maxOpen,
    timeoutPerPlantMinutes: timeout,
  };
}

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

/** Validasi nilai-nilai mentah dari request PATCH /api/devices. */
export function validateExecutionConfig(raw: {
  executionMode?: unknown;
  staggeredOpenDelaySeconds?: unknown;
  maxSolenoidOpen?: unknown;
  timeoutPerPlantMinutes?: unknown;
}): ValidationResult {
  if (raw.executionMode !== undefined) {
    if (!isExecutionMode(raw.executionMode)) {
      return {
        ok: false,
        error: "executionMode harus 'berurutan' atau 'paralel'.",
      };
    }
  }

  if (raw.staggeredOpenDelaySeconds !== undefined) {
    const v = raw.staggeredOpenDelaySeconds;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 300) {
      return { ok: false, error: "staggeredOpenDelaySeconds harus 0-300." };
    }
  }

  if (raw.maxSolenoidOpen !== undefined && raw.maxSolenoidOpen !== null) {
    const v = raw.maxSolenoidOpen;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 1 || v > 1000) {
      return { ok: false, error: "maxSolenoidOpen harus 1-1000 atau null." };
    }
  }

  if (raw.timeoutPerPlantMinutes !== undefined) {
    const v = raw.timeoutPerPlantMinutes;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 1 || v > 1440) {
      return { ok: false, error: "timeoutPerPlantMinutes harus 1-1440." };
    }
  }

  return { ok: true };
}

/**
 * Hitung waktu buka (ms sejak mulai) untuk tiap petak pada mode paralel.
 * Petak ke-i dibuka pada i × jeda. Pada mode berurutan semua 0 (tidak dipakai).
 */
export function computeOpenOffsetsMs(
  plantCount: number,
  config: ExecutionConfig
): number[] {
  if (plantCount <= 0) return [];
  if (config.executionMode !== "paralel") {
    return Array.from({ length: plantCount }, () => 0);
  }
  return Array.from(
    { length: plantCount },
    (_, index) => index * config.staggeredOpenDelaySeconds * 1000
  );
}

/**
 * Tentukan berapa petak yang boleh dibuka bersamaan.
 * `null` pada maxSolenoidOpen berarti tanpa batas.
 */
export function effectiveConcurrency(
  plantCount: number,
  config: ExecutionConfig
): number {
  if (plantCount <= 0) return 0;
  if (config.maxSolenoidOpen == null) return plantCount;
  return Math.max(1, Math.min(plantCount, config.maxSolenoidOpen));
}

/**
 * Deadline timeout untuk sebuah petak (ms epoch) berdasarkan waktu buka.
 * Mode berurutan memakai batas yang sama agar perilaku konsisten.
 */
export function computePlantDeadlineMs(
  openAtMs: number,
  config: ExecutionConfig
): number {
  return openAtMs + config.timeoutPerPlantMinutes * 60_000;
}

/** Deteksi "macet": solenoid terbuka tanpa pulsa aliran dalam batas detik. */
export function isStuckWithoutFlow(params: {
  openAtMs: number;
  nowMs: number;
  flowPulseDetected: boolean;
  thresholdSeconds?: number;
}): boolean {
  const threshold = params.thresholdSeconds ?? 60;
  if (params.flowPulseDetected) return false;
  return params.nowMs - params.openAtMs >= threshold * 1000;
}

/**
 * Batas harian berlaku untuk TOTAL liter semua petak.
 * Kembalikan alokasi target per petak yang sudah dipangkas agar total ≤ limit.
 */
export function allocateTargetsWithDailyLimit(
  plantTargets: number[],
  dailyLimitLiter: number | null
): number[] {
  if (plantTargets.length === 0) return [];
  if (dailyLimitLiter == null) return plantTargets.map((v) => round1(v));

  const total = plantTargets.reduce((sum, v) => sum + v, 0);
  if (total <= dailyLimitLiter || total <= 0) {
    return plantTargets.map((v) => round1(v));
  }

  const scale = dailyLimitLiter / total;
  return plantTargets.map((v) => round1(v * scale));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
