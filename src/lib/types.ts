export type ControlMode = "manual" | "auto";

export type ExecutionMode = "berurutan" | "paralel";

export interface Device {
  id: string;
  name: string;
  owner_name?: string | null;
  is_valve_open: boolean;
  last_flow_lpm: number;
  last_session_liter: number;
  last_target_liter: number;
  last_seen_at: string | null;
  created_at: string;

  // Status perintah terakhir (opsional, diperbarui dari tabel commands)
  pending_command?: string | null; // action "open" | "stop" yang pending
  pending_command_created_at?: string | null;

  // Pengaturan otomatis (lihat 002_auto_schedule.sql)
  control_mode: ControlMode;
  schedule_enabled: boolean;
  schedule_time: string;
  schedule_days: number[];
  stagger_minutes: number;
  timezone: string;
  base_target_liter: number;
  dosage_liter_per_m2: number | null;
  area_m2: number | null;
  plants_count: number | null;
  liter_per_plant: number | null;
  daily_limit_liter: number | null;
  compensation_enabled: boolean;
  max_compensation_pct: number;
  missed_tolerance_minutes: number;
  deviation_alert_pct: number;

  // Mode paralel (default: berurutan untuk kompatibilitas data lama)
  execution_mode: ExecutionMode;
  staggered_open_delay_seconds: number;
  max_solenoid_open: number | null;
  timeout_per_plant_minutes: number;
}

export interface IrrigationSession {
  id: string;
  device_id: string;
  started_at: string;
  ended_at: string | null;
  target_liter: number;
  actual_liter: number;
  stop_reason: string | null;
  status: "active" | "completed";

  plan_id?: string | null;
  wib_date?: string | null;
  source?: "manual" | "auto" | "auto_offline";
  base_liter?: number | null;
  deficit_liter?: number | null;
  compensation_liter?: number | null;
  deviation_pct?: number | null;
}

/** Alias yang dipakai komponen dashboard. */
export type Session = IrrigationSession;

export interface Reading {
  id: number;
  device_id: string;
  session_id: string | null;
  flow_lpm: number;
  session_liter: number;
  valve_open: boolean;
  recorded_at: string;
}

export interface DeviceCommand {
  id: string;
  device_id: string;
  action: "open" | "stop";
  target_liter: number | null;
  status: "pending" | "sent" | "completed" | "cancelled";
  created_at: string;
  sent_at: string | null;
}

export type PlanStatus = "active" | "superseded" | "skipped" | "completed" | "cancelled";

export interface IrrigationPlan {
  id: string;
  device_id: string;
  plan_date: string;
  version: number;
  status: PlanStatus;
  session_id: string;
  scheduled_at: string;
  base_liter: number;
  deficit_liter: number;
  compensation_liter: number;
  target_liter: number;
  daily_limit_liter: number;
  skip_reason: string | null;
  generated_at: string;
  superseded_at: string | null;
}

export type AlertType =
  | "offline_at_schedule"
  | "missed_session"
  | "no_flow"
  | "flow_while_closed"
  | "over_target"
  | "under_target";

export interface Alert {
  id: string;
  device_id: string;
  plan_id: string | null;
  session_id: string | null;
  wib_date: string | null;
  type: AlertType;
  severity: "info" | "warning" | "critical";
  message: string;
  dedupe_key: string;
  acknowledged: boolean;
  created_at: string;
}

export interface DecisionLog {
  id: number;
  device_id: string;
  plan_id: string | null;
  session_id: string | null;
  wib_date: string;
  base_liter: number;
  deficit_liter: number;
  compensation_liter: number;
  target_liter: number;
  daily_limit_liter: number;
  capped: boolean;
  inputs: Record<string, unknown>;
  created_at: string;
}

export type PlantSessionStatus =
  | "target_achieved"
  | "timeout"
  | "macet"
  | "manual_done"
  | "pending";

export interface PlantSessionLog {
  id: number;
  session_id: string;
  plant_id: string;
  started_at: string;
  closed_at: string | null;
  target_liter: number;
  actual_liter: number;
  status: PlantSessionStatus;
  stop_reason: string | null;
  created_at: string;
}

export interface PlanPreview {
  deviceId: string;
  planDate: string;
  timezone: string;
  scheduledAt: string;
  scheduledTime: string;
  scheduledDay: boolean;
  eligibility: {
    eligible: boolean;
    reason:
      | "ELIGIBLE"
      | "MODE_MANUAL"
      | "JADWAL_NONAKTIF"
      | "BUKAN_HARI_JADWAL"
      | "PLAN_SUDAH_ADA";
  };
  existingPlan: {
    id: string;
    version: number;
    status: PlanStatus;
    targetLiter: number;
    skipReason: string | null;
  } | null;
  previous: {
    kind: "auto" | "manual" | "missed" | "skipped" | "none";
    targetLiter?: number | null;
    actualLiter?: number | null;
  };
  target: {
    baseLiter: number;
    deficitLiter: number;
    compensationLiter: number;
    targetLiter: number;
    dailyLimitLiter: number;
    capped: boolean;
    floorApplied: boolean;
    baseFactor: number;
    rawTargetLiter: number;
  };
  executionMode?: ExecutionMode;
  staggeredOpenDelaySeconds?: number;
  maxSolenoidOpen?: number | null;
  timeoutPerPlantMinutes?: number;
}

export const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
