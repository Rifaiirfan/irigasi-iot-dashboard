import type { Device, ExecutionMode } from "./types";
import {
  ALL_SCHEDULE_DAYS,
  DEFAULT_MAX_COMPENSATION,
  DEFAULT_STAGGER_DELAY,
  DEFAULT_TIMEOUT_MINUTES,
  normalizeScheduleDays,
  normalizeScheduleTime,
} from "./schedule";

/** Nilai jadwal yang bisa diedit di tab Penjadwalan. */
export interface DeviceScheduleDraft {
  id: string;
  name: string;
  schedule_enabled: boolean;
  schedule_time: string;
  schedule_days: number[];
  base_target_liter: number;
  execution_mode: ExecutionMode;
  staggered_open_delay_seconds: number;
  max_solenoid_open: number | null;
  timeout_per_plant_minutes: number;
  compensation_enabled: boolean;
  max_compensation_pct: number;
  daily_limit_liter: number | null;
  missed_tolerance_minutes: number;
}

export function draftFromDevice(device: Device): DeviceScheduleDraft {
  return {
    id: device.id,
    name: device.name,
    schedule_enabled: device.schedule_enabled ?? false,
    schedule_time: normalizeScheduleTime(device.schedule_time),
    schedule_days:
      normalizeScheduleDays(device.schedule_days ?? []).length > 0
        ? normalizeScheduleDays(device.schedule_days ?? [])
        : [...ALL_SCHEDULE_DAYS],
    base_target_liter:
      device.base_target_liter || device.last_target_liter || 1,
    execution_mode: device.execution_mode ?? "berurutan",
    staggered_open_delay_seconds:
      device.staggered_open_delay_seconds ?? DEFAULT_STAGGER_DELAY,
    max_solenoid_open: device.max_solenoid_open ?? null,
    timeout_per_plant_minutes:
      device.timeout_per_plant_minutes ?? DEFAULT_TIMEOUT_MINUTES,
    compensation_enabled: device.compensation_enabled ?? true,
    max_compensation_pct:
      device.max_compensation_pct ?? DEFAULT_MAX_COMPENSATION,
    daily_limit_liter: device.daily_limit_liter ?? null,
    missed_tolerance_minutes: device.missed_tolerance_minutes ?? 30,
  };
}

export function buildSchedulePayload(drafts: DeviceScheduleDraft[]) {
  return drafts.map((draft) => ({
    id: draft.id,
    schedule_enabled: draft.schedule_enabled,
    schedule_time: draft.schedule_time,
    schedule_days: normalizeScheduleDays(draft.schedule_days),
    base_target_liter: draft.base_target_liter,
    execution_mode: draft.execution_mode,
    staggered_open_delay_seconds: draft.staggered_open_delay_seconds,
    max_solenoid_open: draft.max_solenoid_open,
    timeout_per_plant_minutes: draft.timeout_per_plant_minutes,
    compensation_enabled: draft.compensation_enabled,
    max_compensation_pct: draft.max_compensation_pct,
    daily_limit_liter: draft.daily_limit_liter,
    missed_tolerance_minutes: draft.missed_tolerance_minutes,
  }));
}

export type SchedulePayloadItem = ReturnType<typeof buildSchedulePayload>[number];
