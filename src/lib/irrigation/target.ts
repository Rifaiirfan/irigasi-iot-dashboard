/**
 * Perhitungan target volume irigasi otomatis.
 *
 * Rumus:
 *   base       = dosis x luas, atau liter/tanaman x jumlah tanaman,
 *                fallback ke base_target_liter
 *   deficit    = target - actual dari sesi otomatis terakhir yang selesai
 *                (missed/offline = target penuh, manual/skip = 0)
 *   kompensasi = clamp(deficit, -max% x base, +max% x base)
 *   target     = round1(base x faktor + kompensasi)
 *   target     = min(target, batas harian)
 *
 * Fungsi di file ini murni (tanpa I/O) supaya mudah diuji dan dipakai
 * baik oleh API preview maupun pembangun plan.
 */

export const DEFAULT_BASE_FACTOR = 1;
export const DEFAULT_MAX_COMPENSATION_PCT = 20;
export const DEFAULT_DAILY_LIMIT_FACTOR = 2;
export const MIN_TARGET_LITER = 0.1;

export interface BaseVolumeInputs {
  dosageLiterPerM2?: number | null;
  areaM2?: number | null;
  plantsCount?: number | null;
  literPerPlant?: number | null;
  baseTargetLiter: number;
}

export type PreviousSessionKind =
  | "auto"
  | "manual"
  | "missed"
  | "skipped"
  | "none";

export interface PreviousSessionInfo {
  kind: PreviousSessionKind;
  targetLiter?: number | null;
  actualLiter?: number | null;
}

export interface TargetInputs {
  baseLiter: number;
  deficitLiter: number;
  baseFactor?: number;
  compensationEnabled?: boolean;
  maxCompensationPct?: number;
  dailyLimitLiter?: number | null;
  dailyLimitFactor?: number;
}

export interface TargetResult {
  baseLiter: number;
  baseFactor: number;
  deficitLiter: number;
  compensationLiter: number;
  rawTargetLiter: number;
  targetLiter: number;
  dailyLimitLiter: number;
  capped: boolean;
  floorApplied: boolean;
}

export interface DailyTargetInputs {
  base: BaseVolumeInputs;
  previous: PreviousSessionInfo;
  baseFactor?: number;
  compensationEnabled?: boolean;
  maxCompensationPct?: number;
  dailyLimitLiter?: number | null;
  dailyLimitFactor?: number;
}

export interface PlanEligibilityInput {
  controlMode: "manual" | "auto";
  scheduleEnabled: boolean;
  /** Hasil `isScheduleDay(planDate, scheduleDays)` dari time.ts. */
  isScheduledDay: boolean;
  hasActivePlan: boolean;
}

export interface PlanEligibility {
  eligible: boolean;
  reason:
    | "ELIGIBLE"
    | "MODE_MANUAL"
    | "JADWAL_NONAKTIF"
    | "BUKAN_HARI_JADWAL"
    | "PLAN_SUDAH_ADA";
}

function isPositive(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Bulatkan ke 1 desimal tanpa efek floating point yang aneh. */
export function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

/**
 * Base volume harian. Prioritas:
 *   1. dosis (L/m2) x luas (m2)
 *   2. liter/tanaman x jumlah tanaman
 *   3. base_target_liter
 */
export function computeBaseLiter(inputs: BaseVolumeInputs): number {
  const { dosageLiterPerM2, areaM2, plantsCount, literPerPlant } = inputs;

  if (isPositive(dosageLiterPerM2) && isPositive(areaM2)) {
    return round1(dosageLiterPerM2 * areaM2);
  }

  if (isPositive(literPerPlant) && isPositive(plantsCount)) {
    return round1(literPerPlant * plantsCount);
  }

  if (isPositive(inputs.baseTargetLiter)) {
    return round1(inputs.baseTargetLiter);
  }

  throw new Error("Base volume tidak valid: isi dosis/luas, liter/tanaman, atau base_target_liter");
}

/**
 * Defisit dari sesi otomatis terakhir.
 * - `auto`    : target - actual (bisa negatif jika kelebihan air)
 * - `missed`  : target penuh
 * - `manual` / `skipped` / `none` : 0 (tidak memengaruhi target berikutnya)
 */
export function computeDeficitLiter(
  previous: PreviousSessionInfo,
  fallbackTargetLiter: number
): number {
  const target = isPositive(previous.targetLiter)
    ? previous.targetLiter
    : fallbackTargetLiter;

  switch (previous.kind) {
    case "auto": {
      const actual = Math.max(0, previous.actualLiter ?? 0);
      return round1(target - actual);
    }
    case "missed":
      return round1(target);
    case "manual":
    case "skipped":
    case "none":
      return 0;
  }
}

export function computeTarget(inputs: TargetInputs): TargetResult {
  const base = round1(inputs.baseLiter);
  if (!isPositive(base)) {
    throw new Error("baseLiter harus > 0");
  }

  const baseFactor = isPositive(inputs.baseFactor)
    ? inputs.baseFactor
    : DEFAULT_BASE_FACTOR;

  const maxCompensationPct = clamp(
    Number.isFinite(inputs.maxCompensationPct as number)
      ? (inputs.maxCompensationPct as number)
      : DEFAULT_MAX_COMPENSATION_PCT,
    0,
    100
  );

  const dailyLimit = isPositive(inputs.dailyLimitLiter)
    ? inputs.dailyLimitLiter
    : base *
      (isPositive(inputs.dailyLimitFactor)
        ? inputs.dailyLimitFactor
        : DEFAULT_DAILY_LIMIT_FACTOR);

  const deficit = Number.isFinite(inputs.deficitLiter)
    ? inputs.deficitLiter
    : 0;

  const maxCompensationLiter = (maxCompensationPct / 100) * base;
  const compensationLiter =
    inputs.compensationEnabled === false
      ? 0
      : clamp(deficit, -maxCompensationLiter, maxCompensationLiter);

  const rawTargetLiter = round1(base * baseFactor + compensationLiter);
  const flooredTarget = Math.max(rawTargetLiter, MIN_TARGET_LITER);
  const capped = flooredTarget > dailyLimit;
  const targetLiter = round1(Math.min(flooredTarget, dailyLimit));

  return {
    baseLiter: base,
    baseFactor,
    deficitLiter: round1(deficit),
    compensationLiter: round1(compensationLiter),
    rawTargetLiter,
    targetLiter,
    dailyLimitLiter: round1(dailyLimit),
    capped,
    floorApplied: rawTargetLiter < MIN_TARGET_LITER,
  };
}

/** Gabungan base + deficit + target untuk satu petak satu hari. */
export function computeDailyTarget(inputs: DailyTargetInputs): TargetResult {
  const baseLiter = computeBaseLiter(inputs.base);
  const deficitLiter = computeDeficitLiter(inputs.previous, baseLiter);

  return computeTarget({
    baseLiter,
    deficitLiter,
    baseFactor: inputs.baseFactor,
    compensationEnabled: inputs.compensationEnabled,
    maxCompensationPct: inputs.maxCompensationPct,
    dailyLimitLiter: inputs.dailyLimitLiter,
    dailyLimitFactor: inputs.dailyLimitFactor,
  });
}

/** Hitung deviasi hasil terhadap target dalam persen. */
export function computeDeviationPct(
  actualLiter: number,
  targetLiter: number
): number {
  if (targetLiter <= 0) return 0;
  return ((actualLiter - targetLiter) / targetLiter) * 100;
}

/** Cek apakah sesi perlu memicu alert over/under target. */
export function evaluateDeviationAlert(
  actualLiter: number,
  targetLiter: number,
  thresholdPct: number
): "over_target" | "under_target" | null {
  const deviation = computeDeviationPct(actualLiter, targetLiter);
  if (deviation > thresholdPct) return "over_target";
  if (deviation < -thresholdPct) return "under_target";
  return null;
}

/** Apakah plan hari ini perlu dibangun? */
export function evaluatePlanEligibility(
  input: PlanEligibilityInput
): PlanEligibility {
  if (input.hasActivePlan) {
    return { eligible: false, reason: "PLAN_SUDAH_ADA" };
  }
  if (input.controlMode !== "auto") {
    return { eligible: false, reason: "MODE_MANUAL" };
  }
  if (!input.scheduleEnabled) {
    return { eligible: false, reason: "JADWAL_NONAKTIF" };
  }
  if (!input.isScheduledDay) {
    return { eligible: false, reason: "BUKAN_HARI_JADWAL" };
  }
  return { eligible: true, reason: "ELIGIBLE" };
}
